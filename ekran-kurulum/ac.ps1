# Yoklama ekranını tam ekran açar. Zamanlanmış görevler ve masaüstü kısayolu
# bunu çalıştırır.
#
# Zamanlanmış görev:  -Ders "Seminer" -Baslangic "13:00"
#   Her ders için dört kez çağrılır: 5 dk önce, ders saatinde, 5 ve 10 dk
#   sonra. Biri tutmazsa sıradaki dener. Ekran zaten açıksa, yoklama yapılıp
#   kapatıldıysa ya da "Bugün bu ders yok" dendiyse hiçbir şey yapmaz.
#   10. dakikada hâlâ yoklama yoksa ekran kırmızı "YOKLAMA ALINMADI" gösterir
#   (bu kararı sayfa verir).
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

# Bu profille açılmış ekran penceresi (yalnızca bizimki, kullanıcının
# kendi Chrome/Edge pencerelerine bakılmaz).
$acik = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*AsistanYoklama\tarayici*' })

if ($acik.Count -gt 0 -and -not $Zorla) { Bildir 'ATLA: ekran zaten açık'; return }

if ($Ders -and $Baslangic -and -not $Zorla) {
  try {
    $q = 'ders=' + [uri]::EscapeDataString($Ders) + '&baslangic=' + [uri]::EscapeDataString($Baslangic)
    $d = Invoke-RestMethod "$Site/api/ekran?$q" -TimeoutSec 15
    if ($d.oturum -and -not $d.oturum.active) { Bildir 'ATLA: yoklama yapılmış ve kapatılmış'; return }
    if (-not $d.oturum -and $d.iptal)         { Bildir 'ATLA: bugün bu ders yok denmiş'; return }
  } catch {
    # Sunucuya ulaşılamadıysa yine de aç: bağlantı sorununu ekran kendisi gösterir.
    Bildir "Durum okunamadı ($($_.Exception.Message)), yine de açılacak"
  }
}

if ($Deneme) { Bildir 'AÇ: ekran açılacak'; return }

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

if (-not $t) { Start-Process $Adres; return }   # son çare: varsayılan tarayıcı

$arg = @('--kiosk', $Adres, '--no-first-run', '--no-default-browser-check', "--user-data-dir=`"$Profil`"")
if ($t.Edge) { $arg += '--edge-kiosk-type=fullscreen' }
Start-Process -FilePath $t.Yol -ArgumentList $arg
