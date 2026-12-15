$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path 'dist/LumaDesk-Setup-x64.exe').Path
$target = Join-Path $env:LOCALAPPDATA 'Programs\LumaDesk'
$exe = Join-Path $target 'LumaDesk.exe'
$protocol = 'HKCU:\Software\Classes\lumadesk\shell\open\command'
if ($env:GITHUB_ACTIONS -ne 'true' -or (Test-Path $target) -or (Test-Path $protocol)) {
  throw 'Use a clean, isolated Windows runner for this installation test.'
}
$hash = (Get-FileHash -Algorithm SHA256 $installer).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$PWD/dist/SHA256SUMS", "$hash  LumaDesk-Setup-x64.exe`n", [Text.Encoding]::ASCII)
Write-Host "Installer SHA256 $hash"
function Invoke-Installer([string]$Path) {
  $result = Start-Process -Wait -PassThru -FilePath $Path -ArgumentList '/VERYSILENT','/NORESTART','/SUPPRESSMSGBOXES','/SP-'
  if ($result.ExitCode -ne 0) { throw "Unexpected installer exit code $($result.ExitCode)" }
}
Invoke-Installer $installer
try {
  $expected = (Get-Content package.json -Raw | ConvertFrom-Json).version
  $actual = (Get-Item $exe).VersionInfo.ProductVersion
  if ($actual -ne $expected -and $actual -ne "$expected.0") { throw "Incorrect version $actual" }
  $command = (Get-Item $protocol).GetValue('')
  if ($command -ne ('"' + $exe + '" -- "%1"')) { throw 'Protocol registration mismatch' }
  if (!(Test-Path (Join-Path $target 'resources\app.asar.unpacked\native\bin\input.exe'))) { throw 'Missing helper' }
  $records = & (Join-Path $target 'resources\app.asar.unpacked\native\bin\input.exe') --displays
  if ($LASTEXITCODE -ne 0 -or !($records -match '^\d+,-?\d+,-?\d+,\d+,\d+$')) { throw 'No Windows monitor geometry found' }
  Write-Host 'Windows display discovery returned a valid monitor'
  Write-Host "Verified installed client $actual and invitation handler."
  node test/package-health.cjs "$exe"
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed release startup checks' }
  node test/packaged-mcp.cjs "$exe"
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed unapproved MCP checks' }
  # The shipped binary has no inspector. Playwright now drives its exact
  # installed ASAR and native executables in the matching test runtime.
  $env:LUMA_ARCHIVE = Join-Path $target 'resources\app.asar'
  $env:LUMA_TEST_SOURCE = $env:LUMA_ARCHIVE
  node test/device-desktop.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Installed device library failed the paired call test' }
  node test/session.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed the WebRTC test' }
  node test/multi.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed the multi-display isolation test' }
  $env:LUMA_RETURN_TEST = '1'
  node test/session.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Return-request test failed' }
  Remove-Item Env:LUMA_RETURN_TEST
  $env:LUMA_FILES_TEST = '1'
  $env:LUMA_TRANSFER_SIZE = '142478377'
  node test/session.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Two-way file test failed' }
  Remove-Item Env:LUMA_FILES_TEST
  # Real WebRTC with a generated desktop. Runner speed is evidence about
  # this VM only. Check the negotiated path and all 20 feedback markers.
  $env:LUMA_EXPECT_DELAY = 'low'
  foreach ($width in 1920,2560) {
    $env:LUMA_WIDTH = "$width"
    $env:LUMA_HEIGHT = if ($width -eq 2560) { '1600' } else { '1080' }
    $result = node test/latency.cjs
    if ($LASTEXITCODE -ne 0) { throw "Scrolling exercise failed at width $width" }
    $run = $result | ConvertFrom-Json
    if ($run.wheelToDecodeMs.samples -ne 20 -or $run.presentedFps -le 0) { throw 'Missing visual feedback' }
    Write-Host "Scrolling $width ($($run.codec)) presented $($run.presentedFps) fps at $($run.width)x$($run.height), decoded marker P50 $($run.wheelToDecodeMs.p50) ms"
    if ($run.callbackLimited) {
      Write-Warning "Video callbacks limited to $($run.callbacksFps) fps. Presentation latency unavailable."
    } else {
      Write-Host "Video marker P50 $($run.wheelToVideoMs.p50) ms and P95 $($run.wheelToVideoMs.p95) ms"
    }
    [IO.File]::WriteAllText("$PWD/dist/scroll-$width.json", "$result", [Text.Encoding]::UTF8)
  }
} finally {
  Invoke-Installer (Join-Path $target 'unins000.exe')
}
if ((Test-Path $exe) -or (Test-Path $protocol)) { throw 'Uninstall left an executable or URL handler' }
Write-Host 'Uninstall verified.'
