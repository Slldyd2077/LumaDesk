$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'The native text probe requires a disposable GitHub-hosted Windows runner.'
}
$target = Join-Path $env:RUNNER_TEMP 'LumaDeskTextFixture.exe'
$events = Join-Path $env:RUNNER_TEMP 'LumaDeskTextFixture.jsonl'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /r:System.Windows.Forms.dll /r:System.Drawing.dll "/out:$target" test\WindowsText.cs
if ($LASTEXITCODE -ne 0) { throw 'Text probe compilation failed' }
node test/keys-fixture.cjs | Set-Content -Path $events -Encoding ascii
if ($LASTEXITCODE -ne 0) { throw 'Keyboard fixture generation failed' }
& $target (Resolve-Path 'native/bin/input.exe').Path $events
if ($LASTEXITCODE -ne 0) { throw 'The Windows text probe did not pass' }
