# Asistan Yoklama - sunum bilgisayarı kurulumu
#
# Her ders için yoklama ekranını tam ekran açan zamanlanmış görevler
# oluşturur. Her derste dört deneme vardır: 5 dk önce, ders saatinde, 5 ve
# 10 dk sonra. Biri tutmazsa sıradaki dener; ekran zaten açıksa denemeler
# bir şey yapmaz. 10. dakikada hâlâ yoklama yoksa ekran kırmızı uyarı verir. Ders programı siteden okunur; program değişirse
# Kur.bat'ı yeniden çalıştırmak yeter. Yönetici yetkisi gerekmez.
param(
  [switch]$Kaldir,
  [switch]$Deneme,   # hiçbir şey kurmadan ne yapılacağını gösterir
  [string]$Site = 'https://asistan-yoklama.vercel.app'
)
$ErrorActionPreference = 'Stop'
# Türkçe karakterler konsolda bozulmasın.
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
# Eski Windows'larda HTTPS isteği TLS 1.2'siz başarısız olur.
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

$Klasor      = Join-Path $env:LOCALAPPDATA 'AsistanYoklama'
$GorevYolu   = '\AsistanYoklama\'
$Kisayol     = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Yoklama Ekranı.lnk'
# Dersin başlangıcına göre deneme dakikaları.
$Denemeler   = -5, 0, 5, 10
$GunlerEn    = 'Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'
$GunlerTr    = 'Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'

function Eski-Gorevleri-Sil {
  $eski = Get-ScheduledTask -TaskPath $GorevYolu -ErrorAction SilentlyContinue
  if ($eski) { $eski | Unregister-ScheduledTask -Confirm:$false }
  return @($eski).Count
}

if ($Kaldir) {
  $n = Eski-Gorevleri-Sil
  if (Test-Path $Kisayol) { Remove-Item $Kisayol -Force }
  if (Test-Path $Klasor)  { Remove-Item $Klasor -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Host "Kaldırıldı: $n zamanlanmış görev, masaüstü kısayolu ve dosyalar." -ForegroundColor Green
  return
}

Write-Host "Ders programı okunuyor: $Site/api/program"
$program = @((Invoke-RestMethod "$Site/api/program" -TimeoutSec 30).program)
if ($program.Count -eq 0) { throw 'Ders programı boş geldi.' }

# Her ders için deneme saatleri. Ders öncesi deneme, o saatte BAŞKA bir ders
# hâlâ sürüyorsa (Cuma 10:00 dersi 11:00'e kadar) atlanır: o dersin
# sunumunun üstüne açılmasın.
function Dk([string]$s) { $p = $s.Split(':'); [int]$p[0] * 60 + [int]$p[1] }
function Ss([int]$d) { '{0:D2}:{1:D2}' -f [int][math]::Floor($d / 60), [int]($d % 60) }
$plan = foreach ($d in $program) {
  $bas = Dk $d.startTime
  $saatler = foreach ($f in $Denemeler) {
    $t = $bas + $f
    if ($f -lt 0) {
      $suren = $program | Where-Object {
        $_.dayOfWeek -eq $d.dayOfWeek -and (Dk $_.startTime) -lt $bas -and (Dk $_.endTime) -gt $t
      }
      if ($suren) { continue }
    }
    Ss $t
  }
  [pscustomobject]@{
    Gun     = [int]$d.dayOfWeek
    Ders    = ($d.lessonName -replace '"', '')
    Baslar  = $d.startTime
    Saatler = @($saatler)
  }
}

Write-Host ''
Write-Host 'Yoklama ekranı şu saatlerde açılmayı deneyecek:' -ForegroundColor Cyan
$plan | Sort-Object Gun, Baslar | ForEach-Object {
  Write-Host ('  {0,-10} {1} {2,-22} {3}' -f $GunlerTr[$_.Gun], $_.Baslar, $_.Ders, ($_.Saatler -join ', '))
}
Write-Host '  (Ekran ilk denemede açıldıysa sonrakiler bir şey yapmaz. Son denemede'
Write-Host '   hâlâ yoklama yoksa ekranda kırmızı "YOKLAMA ALINMADI" uyarısı çıkar.)'
Write-Host ''

if ($Deneme) { Write-Host '[Deneme modu: hiçbir şey kurulmadı]' -ForegroundColor Yellow; return }

# 1) Açıcı betiği kalıcı bir yere kopyala
New-Item -ItemType Directory -Force $Klasor | Out-Null
$Acici = Join-Path $Klasor 'ac.ps1'
Copy-Item (Join-Path $PSScriptRoot 'ac.ps1') $Acici -Force
Unblock-File $Acici -ErrorAction SilentlyContinue

# 2) Eski görevleri temizle, yenilerini kur (her ders tek görev, dört tetik)
[void](Eski-Gorevleri-Sil)
$ayarlar  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
              -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew
$kullanici = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) `
              -LogonType Interactive -RunLevel Limited

foreach ($p in $plan) {
  $eylem = New-ScheduledTaskAction -Execute 'powershell.exe' `
             -Argument ("-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Acici`" -Ders `"{0}`" -Baslangic {1}" -f $p.Ders, $p.Baslar)
  $tetikler = foreach ($s in $p.Saatler) {
    New-ScheduledTaskTrigger -Weekly -DaysOfWeek $GunlerEn[$p.Gun] -At ([datetime]::ParseExact($s, 'HH:mm', $null))
  }
  $ad = '{0} {1} - {2}' -f $GunlerTr[$p.Gun], $p.Baslar.Replace(':', '.'), $p.Ders
  Register-ScheduledTask -TaskPath $GorevYolu -TaskName $ad -Action $eylem -Trigger $tetikler `
    -Settings $ayarlar -Principal $kullanici -Description 'Asistan Yoklama ekranını açar.' | Out-Null
}

# 3) Masaüstü kısayolu: ekranı elle açmak için
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($Kisayol)
$lnk.TargetPath = 'powershell.exe'
$lnk.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Acici`" -Zorla"
$lnk.WindowStyle = 7
$lnk.Description = 'Asistan Yoklama ekranını açar'
$lnk.Save()

$tetikSayisi = ($plan | ForEach-Object { $_.Saatler.Count } | Measure-Object -Sum).Sum
Write-Host "Kuruldu: $(@($plan).Count) ders, $tetikSayisi deneme saati + masaüstünde 'Yoklama Ekranı' kısayolu." -ForegroundColor Green
Write-Host 'Bilgisayar açık ve oturum açılmış olduğu sürece ekran ders saatinde kendiliğinden gelir.'
