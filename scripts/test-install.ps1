# Exercise the exact published asset in Windows PowerShell, including the no-download path.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This test requires a clean GitHub-hosted Windows runner.' }
$manifest = Get-Content install.json -Raw | ConvertFrom-Json
$dir = Join-Path $env:LOCALAPPDATA 'Programs\LumaDesk'
if (Test-Path -LiteralPath $dir) { throw 'Unexpected existing installation' }
$file = Join-Path $env:RUNNER_TEMP $manifest.platforms.windows_x64.file
function Invoke-Check([string] $Expected, [string[]] $Options) {
    $result = & powershell.exe -NoProfile -File .\scripts\install.ps1 @Options
    $code = $LASTEXITCODE
    $receipt = ($result | Select-Object -Last 1) | ConvertFrom-Json
    if ($receipt.status -eq 'error') {
        if ($code -eq 0 -or $receipt.reason -ne $Expected) { throw "Expected $Expected, received $result" }
    } elseif ($code -ne 0 -or $receipt.status -ne $Expected -or $receipt.version -ne $manifest.version -or $receipt.launched) {
        throw "Expected $Expected, received $result"
    }
    Write-Host "Passed $Expected"
}
Invoke-Check 'not_installed' @('-Status')
Invoke-Check 'size_mismatch' @('-Package','LICENSE')
& gh.exe release download $manifest.release --repo $manifest.repository --pattern $manifest.platforms.windows_x64.file --dir $env:RUNNER_TEMP
if ($LASTEXITCODE -ne 0) { throw 'Release download failed' }
Invoke-Check 'verified' @('-VerifyOnly','-Package',$file)
if (Test-Path -LiteralPath $dir) { throw 'Verification changed the installation' }
$stream = [IO.File]::Open($file,'Open','ReadWrite')
try {
    $value = $stream.ReadByte()
    $stream.Position = 0
    $stream.WriteByte($value -bxor 1)
} finally { $stream.Dispose() }
Invoke-Check 'digest_mismatch' @('-Package',$file)
if (Test-Path -LiteralPath $dir) { throw 'Tampered installer executed' }
try {
    Invoke-Check 'installed' @()
    Invoke-Check 'already_installed' @('-Status')
    Invoke-Check 'already_installed' @('-Package',$file)
    if (Get-Process -Name LumaDesk -ErrorAction SilentlyContinue) { throw 'Unexpected auto-start' }
} finally {
    $uninstall = Join-Path $dir 'unins000.exe'
    if (Test-Path -LiteralPath $uninstall) {
        $result = Start-Process -Wait -PassThru -FilePath $uninstall -ArgumentList '/VERYSILENT','/NORESTART'
        if ($result.ExitCode) { throw 'Removal failed' }
    }
}
Invoke-Check 'not_installed' @('-Status')
# The last child process correctly exits 1 for a missing app. Return the
# assertion result, rather than leaking that expected code to the CI shell.
exit 0
