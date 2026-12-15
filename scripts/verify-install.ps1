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
  if (!(Test-Path (Join-Path $target 'resources\app\native\bin\input.exe'))) { throw 'Missing helper' }
  $records = & (Join-Path $target 'resources\app\native\bin\input.exe') --displays
  if ($LASTEXITCODE -ne 0 -or !($records -match '^\d+,-?\d+,-?\d+,\d+,\d+$')) { throw 'No Windows monitor geometry found' }
  Write-Host 'Windows display discovery returned a valid monitor'
  Write-Host "Verified installed client $actual and invitation handler."
  $env:LUMA_EXECUTABLE = $exe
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
} finally {
  Invoke-Installer (Join-Path $target 'unins000.exe')
}
if ((Test-Path $exe) -or (Test-Path $protocol)) { throw 'Uninstall left an executable or URL handler' }
Write-Host 'Uninstall verified.'
