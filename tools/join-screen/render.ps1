# Renders tools/join-screen/compose.html to assets/join/join-background.jpg
# with Microsoft Edge in headless mode. Run from the system folder:
#   powershell -ExecutionPolicy Bypass -File tools/join-screen/render.ps1
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$html = Join-Path $PSScriptRoot 'compose.html'
$png  = Join-Path $env:TEMP 'var-borg-join.png'
$jpg  = Join-Path $root 'assets\join\join-background.jpg'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'

if (Test-Path $png) { Remove-Item $png }
$url = ([Uri]$html).AbsoluteUri
& $edge --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files `
  --force-device-scale-factor=1 --window-size=1920,1080 --virtual-time-budget=4000 `
  "--screenshot=$png" $url | Out-Null
$wait = 0
while (-not (Test-Path $png) -and $wait -lt 30) { Start-Sleep -Milliseconds 500; $wait++ }
if (-not (Test-Path $png)) { throw 'Edge did not write the screenshot.' }

# PNG -> JPEG (quality 90) with Windows' own imaging library.
Add-Type -AssemblyName PresentationCore
$frame = [System.Windows.Media.Imaging.BitmapDecoder]::Create([Uri]$png, 'None', 'OnLoad').Frames[0]
$enc = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder
$enc.QualityLevel = 90
$enc.Frames.Add($frame)
$out = [IO.File]::Create($jpg)
try { $enc.Save($out) } finally { $out.Close() }
Remove-Item $png
"Wrote $jpg ($([math]::Round((Get-Item $jpg).Length / 1KB)) KB)"
