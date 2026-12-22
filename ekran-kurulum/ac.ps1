# Yoklama ekranını tam ekran açar. Zamanlanmış görev ve masaüstü kısayolu
# bunu çalıştırır.
$Adres  = 'https://asistan-yoklama.vercel.app/ekran'
# Ayrı tarayıcı profili: kullanıcının kendi açık tarayıcısına dokunulmaz ve
# tam ekran ayarı her seferinde uygulanır.
$Profil = Join-Path $env:LOCALAPPDATA 'AsistanYoklama\tarayici'

# Önceki ders için açılmış ekran penceresi varsa kapat (yalnızca bu profil).
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*AsistanYoklama\tarayici*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 700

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
