# Yoklama ekranını tam ekran açar. Zamanlanmış görevler ve masaüstü kısayolu
# bunu çalıştırır.
#
# Zamanlanmış görev:  -Ders "Seminer" -Baslangic "13:00"
#   Her ders için dört kez çağrılır: 5 dk önce, ders saatinde, 5 ve 10 dk
#   sonra. Biri tutmazsa sıradaki dener. Ekran zaten açıksa, yoklama yapılıp
#   kapatıldıysa ya da "Bugün bu ders yok" dendiyse hiçbir şey yapmaz.
#   10. dakikada hâlâ yoklama yoksa ekran kırmızı "YOKLAMA ALINMADI" gösterir
#   (bu kararı sayfa verir).
#   Yoklama henüz alınmamışsa ekran, o sırada açık olan sunumun ÖNÜNE
#   getirilir; arkada kalmış açık bir ekran da öne çekilir. Yoklama açıksa
#   (QR okutuluyorsa) sunum bölünmez. Ekran en üstte SABİTLENMEZ: Alt+Tab
#   ile sunuma dönülebilir.
# Masaüstü kısayolu:  -Zorla  → açık ekranı kapatıp yeniden açar.
param(
  [string]$Ders = '',
  [string]$Baslangic = '',
  [switch]$Zorla,
  [switch]$Deneme,   # hiçbir şey açmadan ne yapılacağını yazar
  [string]$Site = 'https://asistan-yoklama.vercel.app'
)
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
# Eski Windows'larda HTTPS isteği TLS 1.2'siz başarısız olur.
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

$Adres  = "$Site/ekran"
# Ayrı tarayıcı profili: kullanıcının kendi açık tarayıcısına dokunulmaz ve
# tam ekran ayarı her seferinde uygulanır.
$Profil = Join-Path $env:LOCALAPPDATA 'AsistanYoklama\tarayici'

function Bildir([string]$m) { if ($Deneme) { Write-Host $m } }

# Windows, arka planda çalışan bir programın (zamanlanmış görev) pencereyi
# öne almasını engeller; pencere yalnızca görev çubuğunda yanıp söner.
# Alt tuşuna basıp bırakmak ve öndeki pencerenin girdisine bağlanmak bu
# kilidi aşar. Pencere bir anlığına "en üstte" yapılıp hemen geri alınır:
# önde kalır ama sabitlenmez.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class YoklamaPencere {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool baglan);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

  public static bool OneGetir(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);                       // simge durumundaysa geri getir
    const uint BOYUT_YER_SABIT_GOSTER = 0x0001 | 0x0002 | 0x0040;
    SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, BOYUT_YER_SABIT_GOSTER);   // en üste
    keybd_event(0x12, 0, 0, UIntPtr.Zero);                   // Alt bas
    keybd_event(0x12, 0, 2, UIntPtr.Zero);                   // Alt bırak
    uint onde = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
    uint ben = GetCurrentThreadId();
    bool bagli = onde != 0 && onde != ben && AttachThreadInput(ben, onde, true);
    BringWindowToTop(h);
    bool tamam = SetForegroundWindow(h);
    if (bagli) AttachThreadInput(ben, onde, false);
    SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, BOYUT_YER_SABIT_GOSTER);   // sabitlemeyi kaldır, önde kalır
    return tamam && GetForegroundWindow() == h;
  }
}
'@

# Bu profille açılmış ekranın penceresi (pencere sahibi olan tarayıcı süreci).
function Pencere-Bul {
  foreach ($s in @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
                   Where-Object { $_.CommandLine -like '*AsistanYoklama\tarayici*' })) {
    $g = Get-Process -Id $s.ProcessId -ErrorAction SilentlyContinue
    if ($g -and $g.MainWindowHandle -ne [IntPtr]::Zero) { return $g.MainWindowHandle }
  }
  return [IntPtr]::Zero
}

function One-Getir([int]$BekleSn = 0) {
  $son = (Get-Date).AddSeconds($BekleSn)
  do {
    $h = Pencere-Bul
    if ($h -ne [IntPtr]::Zero) {
      # Kiosk penceresi açılırken bir kez daha denemek gerekebiliyor.
      for ($i = 0; $i -lt 3; $i++) {
        if ([YoklamaPencere]::OneGetir($h)) { return $true }
        Start-Sleep -Milliseconds 500
      }
      return $false
    }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $son)
  return $false
}

# Bu profille açılmış ekran penceresi (yalnızca bizimki, kullanıcının
# kendi Chrome/Edge pencerelerine bakılmaz).
$acik = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*AsistanYoklama\tarayici*' })

# Bu dersin bugünkü yoklama durumu. $d boş kalırsa sunucuya ulaşılamamıştır.
$d = $null
if ($Ders -and $Baslangic -and -not $Zorla) {
  try {
    $q = 'ders=' + [uri]::EscapeDataString($Ders) + '&baslangic=' + [uri]::EscapeDataString($Baslangic)
    $d = Invoke-RestMethod "$Site/api/ekran?$q" -TimeoutSec 15
  } catch {
    # Sunucuya ulaşılamadıysa yine de aç: bağlantı sorununu ekran kendisi gösterir.
    Bildir "Durum okunamadı ($($_.Exception.Message))"
  }
}
$yoklamaYok = -not $d -or (-not $d.oturum -and -not $d.iptal)

if ($acik.Count -gt 0 -and -not $Zorla) {
  if ($yoklamaYok) {
    if ($Deneme) { Bildir 'ÖNE GETİR: ekran açık ama yoklama yok'; return }
    [void](One-Getir)
    return
  }
  Bildir 'ATLA: ekran zaten açık, yoklama açık ya da bitmiş'
  return
}

if ($d -and $d.oturum -and -not $d.oturum.active) { Bildir 'ATLA: yoklama yapılmış ve kapatılmış'; return }
if ($d -and -not $d.oturum -and $d.iptal)         { Bildir 'ATLA: bugün bu ders yok denmiş'; return }

if ($Deneme) { Bildir 'AÇ: ekran açılacak ve öne getirilecek'; return }

if ($acik.Count -gt 0) {
  $acik | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 700
}

# Önce Chrome; Chrome yüklü değilse Edge (Windows ile hep gelir).
$adaylar = @(
  @{ Yol = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe";         Edge = $false },
  @{ Yol = "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe";  Edge = $false },
  @{ Yol = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe";         Edge = $false },
  @{ Yol = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"; Edge = $true },
  @{ Yol = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe";       Edge = $true }
)
$t = $adaylar | Where-Object { $_.Yol -and (Test-Path $_.Yol) } | Select-Object -First 1

if (-not $t) { Start-Process $Adres; return }   # son çare: varsayılan tarayıcı (öne getirilemez)

$arg = @('--kiosk', $Adres, '--no-first-run', '--no-default-browser-check', "--user-data-dir=`"$Profil`"")
if ($t.Edge) { $arg += '--edge-kiosk-type=fullscreen' }
Start-Process -FilePath $t.Yol -ArgumentList $arg

# Tarayıcı açılırken pencere sunumun arkasında kalmasın.
[void](One-Getir -BekleSn 20)
