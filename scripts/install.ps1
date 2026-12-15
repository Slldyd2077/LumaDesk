#Requires -Version 5.1
# LumaDesk for the current Windows user. No background service or permission changes.
[CmdletBinding(DefaultParameterSetName='Install')]
param(
    [Parameter(ParameterSetName='Install')][Parameter(ParameterSetName='Verify')][string]$Package,
    [Parameter(Mandatory, ParameterSetName='Verify')][switch]$VerifyOnly,
    [Parameter(Mandatory, ParameterSetName='Status')][switch]$Status,
    [Parameter(ParameterSetName='Install')][switch]$Update
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$work = $null
function Stop-LumaInstall([string]$Reason) {
    throw [System.InvalidOperationException]::new("LumaDesk/$Reason")
}
function Write-LumaReceipt([string]$State) {
    [ordered]@{status=$State;version=$version;platform='windows_x64';launched=$false} | ConvertTo-Json -Compress
}
function Get-LumaVersion {
    $archive = Join-Path $target 'resources\app.asar'
    if (Test-Path -LiteralPath $archive -PathType Leaf) {
        foreach ($part in @($exe, (Join-Path $target 'resources\app.asar.unpacked\native\bin\input.exe'),
            (Join-Path $target 'resources\app.asar.unpacked\native\bin\trust.exe'))) {
            if (!(Test-Path -LiteralPath $part -PathType Leaf)) { Stop-LumaInstall invalid_existing_install }
        }
        $metadata = (Get-Item -LiteralPath $exe).VersionInfo
        if ($metadata.ProductName -cne 'LumaDesk' -or $metadata.ProductVersion -notmatch '^(\d+\.\d+\.\d+)(?:\.0)?$') {
            Stop-LumaInstall invalid_existing_install
        }
        return $Matches[1]
    }
    $meta = Join-Path $target 'resources\app\package.json'
    $helper = Join-Path $target 'resources\app\native\bin\input.exe'
    if (!(Test-Path -LiteralPath $exe -PathType Leaf) -or !(Test-Path -LiteralPath $helper -PathType Leaf) -or
        !(Test-Path -LiteralPath $meta -PathType Leaf)) { Stop-LumaInstall invalid_existing_install }
    $product = Get-Content -LiteralPath $meta -Raw -Encoding UTF8 | ConvertFrom-Json
    $actual = (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
    if ($product.name -cne 'lumadesk' -or $product.version -notmatch '^\d+\.\d+\.\d+$' -or
        ($actual -ne $product.version -and $actual -ne "$($product.version).0")) { Stop-LumaInstall invalid_existing_install }
    return $product.version
}
try {
    if ($env:OS -ne 'Windows_NT' -or ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -and $env:PROCESSOR_ARCHITEW6432 -ne 'AMD64')) {
        Stop-LumaInstall unsupported_platform
    }
    $manifest = Join-Path (Split-Path -Parent $PSScriptRoot) 'install.json'
    if (!(Test-Path -LiteralPath $manifest -PathType Leaf)) { Stop-LumaInstall missing_manifest }
    $release = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
    $repo = 'Slldyd2077/LumaDesk'
    $asset = $release.platforms.windows_x64
    $version = $release.version
    $tag = $release.release
    if ($release.repository -cne $repo -or $release.schemaVersion -ne 1 -or $asset.file -cne 'LumaDesk-Setup-x64.exe' -or
        $version -notmatch '^\d+\.\d+\.\d+$' -or $tag -cnotmatch ('^v' + [regex]::Escape($version) + '-preview\.\d+$') -or
        $asset.sha256 -cnotmatch '^[0-9a-f]{64}$' -or [long]$asset.size -le 0) { Stop-LumaInstall invalid_manifest }
    $target = Join-Path $env:LOCALAPPDATA 'Programs\LumaDesk'
    $exe = Join-Path $target 'LumaDesk.exe'
    if (!$VerifyOnly) {
        if (Test-Path -LiteralPath $target) {
            if ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-LumaInstall invalid_destination }
            $old = Get-LumaVersion
            if ($old -eq $version) { Write-LumaReceipt already_installed; return }
            if (!$Update) { Stop-LumaInstall different_version }
            if ([version]$old -gt [version]$version) { Stop-LumaInstall downgrade }
            if (Get-Process -Name LumaDesk -ErrorAction SilentlyContinue) { Stop-LumaInstall close_app }
        } elseif ($Status) { Stop-LumaInstall not_installed }
    }
    $work = Join-Path ([IO.Path]::GetTempPath()) ('lumadesk-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    $setup = Join-Path $work $asset.file
    if ($Package) {
        if (!(Test-Path -LiteralPath $Package -PathType Leaf)) { Stop-LumaInstall missing_package }
        Copy-Item -LiteralPath $Package -Destination $setup
    } else {
        $uri = "https://github.com/$repo/releases/download/$tag/$($asset.file)"
        try { Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $setup }
        catch { Stop-LumaInstall release_unavailable }
    }
    if ((Get-Item -LiteralPath $setup).Length -ne [long]$asset.size) { Stop-LumaInstall size_mismatch }
    # Windows PowerShell may inherit a different module path from an agent.
    # Stream through .NET so the check is independent of Get-FileHash autoload.
    $hasher = [System.Security.Cryptography.SHA256]::Create()
    try {
        $stream = [System.IO.File]::OpenRead($setup)
        try { $digest = [BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-', '') }
        finally { $stream.Dispose() }
    } finally { $hasher.Dispose() }
    if ($digest -ne $asset.sha256) { Stop-LumaInstall digest_mismatch }
    if ($VerifyOnly) { Write-LumaReceipt verified; return }
    $flags = @('/SILENT','/NORESTART','/NOCLOSEAPPLICATIONS','/NORESTARTAPPLICATIONS','/SP-',('/DIR="' + $target + '"'))
    $process = Start-Process -FilePath $setup -ArgumentList $flags -Wait -PassThru
    if ($process.ExitCode -ne 0) { Stop-LumaInstall installation_failed }
    if ((Get-LumaVersion) -ne $version) { Stop-LumaInstall verification_failed }
    Write-LumaReceipt installed
} catch {
    $reason = 'installation_error'
    if ($env:GITHUB_ACTIONS -eq 'true' -and $env:RUNNER_ENVIRONMENT -eq 'github-hosted') {
        [Console]::Error.WriteLine('Installer line ' + $_.InvocationInfo.ScriptLineNumber + ' / ' + $_.Exception.GetType().Name)
    }
    if ($_.Exception.Message -match '^LumaDesk/([a-z_]+)$') { $reason = $Matches[1] }
    [ordered]@{status='error';reason=$reason} | ConvertTo-Json -Compress
    exit 1
} finally {
    if ($work -and (Test-Path -LiteralPath $work)) { Remove-Item -LiteralPath $work -Recurse -Force }
}
