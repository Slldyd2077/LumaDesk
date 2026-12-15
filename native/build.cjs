'use strict'

const { spawnSync } = require('node:child_process')
const { copyFileSync,existsSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs')
const { join,dirname } = require('node:path')
const { tmpdir } = require('node:os')

function build(tool, args) {
  const child = spawnSync(tool, args, { cwd: __dirname, stdio: 'inherit', windowsHide: true })
  if (child.error) throw child.error
  if (child.status !== 0) throw new Error('Native input build failed')
}

mkdirSync(join(__dirname, 'bin'), { recursive: true })
if (process.platform === 'darwin') {
  const cache = mkdtempSync(join(tmpdir(), 'lumadesk-swift-'))
  try {
    copyFileSync(join(__dirname,'Input.swift'),join(cache,'main.swift'))
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
    build('/usr/bin/swiftc', ['-O', '-target', arch + '-apple-macosx13.0',
      '-module-cache-path', cache, join(cache,'main.swift'),'Focus.swift','-o','bin/input'])
    build('/usr/bin/swiftc', ['-O', '-target', arch + '-apple-macosx13.0',
      '-module-cache-path', cache, 'Trust.swift', '-o', 'bin/trust'])
    build('/usr/bin/swiftc', ['-O', '-target', arch + '-apple-macosx13.0',
      '-module-cache-path', cache, 'UpdateKit.swift','Update.swift', '-o', 'bin/update'])
  } finally {
    rmSync(cache, { recursive: true, force: true })
  }
} else if (process.platform === 'win32') {
  const compiler = ['Framework64', 'Framework']
    .map(dir => join(process.env.SystemRoot, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe'))
    .find(file => existsSync(file))
  if (!compiler) throw new Error('The .NET Framework 4.x compiler is required')
  build(compiler, ['/nologo', '/optimize+', '/platform:anycpu', '/target:exe',
    '/r:System.Runtime.Serialization.dll','/r:System.Core.dll',
    ...['UIAutomationClient.dll','UIAutomationTypes.dll','WindowsBase.dll'].map(dll=>'/r:'+join(dirname(compiler),'WPF',dll)),
    '/out:bin/input.exe','Input.cs','Focus.cs'])
  build(compiler, ['/nologo','/optimize+','/platform:anycpu','/out:bin/trust.exe','Trust.cs'])
  build(compiler, ['/nologo','/optimize+','/platform:x64','/target:exe','/r:System.Core.dll','/out:bin/mcp.exe','Mcp.cs'])
  build(compiler, ['/nologo','/optimize+','/platform:anycpu','/r:System.Core.dll','/out:bin/update.exe','Update.cs','UpdateTransaction.cs','UpdateGuard.cs'])
} else {
  throw new Error('Input is supported on macOS and Windows')
}
