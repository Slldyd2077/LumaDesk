$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
  throw "This test requires a disposable hosted runner"
}
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$root = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$compiler = Join-Path $root 'VC\Auxiliary\Build\vcvars64.bat'
New-Item -ItemType Directory -Force -Path 'dist/media' | Out-Null
$build = 'call "'+$compiler+'" && cl.exe /EHsc /std:c++20 /O2 /nologo /DUNICODE /D_UNICODE /DNOMINMAX test\media\windows-capture.cpp /Fo:dist\media\capture.obj /Fe:dist\media\capture.exe /link d3d11.lib dxgi.lib dwmapi.lib user32.lib gdi32.lib windowsapp.lib'
& cmd.exe /d /c $build
if ($LASTEXITCODE -ne 0) { throw 'D3D11 benchmark build failed' }
$records = & .\dist\media\capture.exe
if ($LASTEXITCODE -ne 0 -or $records.Count -ne 4) { throw 'Capture fixture failed' }
foreach ($line in $records) { $null = ConvertFrom-Json $line; Write-Output $line }
[IO.File]::WriteAllLines("$PWD/dist/media/native-windows.jsonl",$records,[Text.Encoding]::UTF8)
