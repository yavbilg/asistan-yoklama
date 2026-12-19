# Asistan Yoklama - sunum bilgisayarı kurulumu
#
# Her dersten 5 dakika önce yoklama ekranını tam ekran açan zamanlanmış
# görevler oluşturur. Ders programı siteden okunur; program değişirse
# Kur.bat'ı yeniden çalıştırmak yeter. Yönetici yetkisi gerekmez.
param(
  [switch]$Kaldir,
  [switch]$Deneme,   # hiçbir şey kurmadan ne yapılacağını gösterir
  [string]$Site = 'https://asistan-yoklama.vercel.app'
)
$ErrorActionPreference = 'Stop'
# Türkçe karakterler konsolda bozulmasın.
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$Klasor      = Join-Path $env:LOCALAPPDATA 'AsistanYoklama'
$GorevYolu   = '\AsistanYoklama\'
$Kisayol     = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Yoklama Ekranı.lnk'
$OnceDk      = 5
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

# Her ders için açılış saati: 5 dk önce. Ama o saatte BAŞKA bir ders hâlâ
# sürüyorsa (Cuma 10:00 dersi 11:00'e kadar) o dersin sunumunun üstüne
# açılmasın diye tam başlangıç saatinde açılır.
function Dk([string]$s) { $p = $s.Split(':'); [int]$p[0] * 60 + [int]$p[1] }
$plan = foreach ($d in $program) {
  $bas = Dk $d.startTime
  $acilis = $bas - $OnceDk
  $suren = $program | Where-Object {
    $_.dayOfWeek -eq $d.dayOfWeek -and (Dk $_.startTime) -lt $bas -and (Dk $_.endTime) -gt $acilis
  }
  if ($suren) { $acilis = $bas }
  [pscustomobject]@{
    Gun    = [int]$d.dayOfWeek
    Saat   = '{0:D2}:{1:D2}' -f [int][math]::Floor($acilis / 60), [int]($acilis % 60)
    Ders   = $d.lessonName
    Baslar = $d.startTime
  }
}

Write-Host ''
Write-Host 'Yoklama ekranı şu saatlerde kendiliğinden açılacak:' -ForegroundColor Cyan
$plan | Sort-Object Gun, Saat | ForEach-Object {
  Write-Host ('  {0,-10} {1}   ({2}, ders {3})' -f $GunlerTr[$_.Gun], $_.Saat, $_.Ders, $_.Baslar)
}
Write-Host ''

if ($Deneme) { Write-Host '[Deneme modu: hiçbir şey kurulmadı]' -ForegroundColor Yellow; return }

# 1) Açıcı betiği kalıcı bir yere kopyala
New-Item -ItemType Directory -Force $Klasor | Out-Null
$Acici = Join-Path $Klasor 'ac.ps1'
Copy-Item (Join-Path $PSScriptRoot 'ac.ps1') $Acici -Force
Unblock-File $Acici -ErrorAction SilentlyContinue

# 2) Eski görevleri temizle, yenilerini kur
[void](Eski-Gorevleri-Sil)
$eylem    = New-ScheduledTaskAction -Execute 'powershell.exe' `
              -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Acici`""
$ayarlar  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
              -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$kullanici = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) `
              -LogonType Interactive -RunLevel Limited

foreach ($p in $plan) {
  $tetik = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $GunlerEn[$p.Gun] -At ([datetime]::ParseExact($p.Saat, 'HH:mm', $null))
  $ad = '{0} {1} - {2}' -f $GunlerTr[$p.Gun], $p.Saat.Replace(':', '.'), $p.Ders
  Register-ScheduledTask -TaskPath $GorevYolu -TaskName $ad -Action $eylem -Trigger $tetik `
    -Settings $ayarlar -Principal $kullanici -Description 'Asistan Yoklama ekranını açar.' | Out-Null
}

# 3) Masaüstü kısayolu: ekranı elle açmak için
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($Kisayol)
$lnk.TargetPath = 'powershell.exe'
$lnk.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Acici`""
$lnk.WindowStyle = 7
$lnk.Description = 'Asistan Yoklama ekranını açar'
$lnk.Save()

Write-Host "Kuruldu: $(@($plan).Count) zamanlanmış görev + masaüstünde 'Yoklama Ekranı' kısayolu." -ForegroundColor Green
Write-Host 'Bilgisayar açık ve oturum açılmış olduğu sürece ekran ders saatinde kendiliğinden gelir.'
