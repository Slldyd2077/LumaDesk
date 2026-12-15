'use strict'

const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join, dirname } = require('node:path')
const sharp = require('sharp')
const {flipFuses,FuseVersion,FuseV1Options:F}=require('@electron/fuses')
const {extractFile}=require('@electron/asar')
const { packager } = require('@electron/packager')
const pkg = require('../package.json')

const root = join(__dirname, '..')
const windows = process.platform === 'win32'
const dist = join(root, 'dist')
const name = pkg.productName
const helper = windows ? 'native/bin/input.exe' : 'native/bin/input'
const updateHelper=windows?'native/bin/update.exe':'native/bin/update'
const vaultHelper=windows?'native/bin/trust.exe':'native/bin/trust'
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: 'inherit', windowsHide: true })

// Build the runtime from a positive list. Never point packager at a developer's checkout.
function stage(dir) {
  const files = [
    'package.json', 'LICENSE', 'native/index.cjs', 'native/keys.cjs','native/location.cjs', helper, vaultHelper,updateHelper, 'signaling/server.cjs',
    'ui/focus-bridge.js','ui/inspection.js','src/agent/local.cjs','src/agent/stdio.cjs','src/agent/tools.cjs','src/agent/focus.cjs','ui/agent-control.js','src/session-limit.cjs','src/session-activity.cjs','src/maintenance.cjs','src/updates/journal.cjs','src/updates/handoff.cjs','src/updates/installer.cjs','src/updates/catalog.cjs','src/updates/manager.cjs',
    'src/devices/crypto.cjs', 'src/devices/keyring.cjs', 'src/devices/store.cjs', 'src/devices/grant.cjs', 'src/devices/transport.cjs',
    'src/devices/presence.cjs', 'src/devices/handshake.cjs', 'src/devices/directory.cjs',
    'src/devices/policy.cjs', 'src/devices/runtime.cjs', 'signaling/presence.cjs',
    'ui/maintenance.css','ui/maintenance.js','ui/devices.css', 'ui/device-view.js', 'ui/devices.js',
    'src/transfer-checkpoints.cjs','src/transfer-tree.cjs','src/clipboard-consent.cjs','src/clipboard.cjs','ui/exchange-policy.js','ui/clipboard.js','src/main.cjs', 'src/identify.cjs', 'ui/identify.html', 'ui/identify.css', 'src/displays.cjs', 'src/folder.cjs', 'src/transfers.cjs', 'src/preload.cjs', 'src/stop.cjs',
    'ui/index.html', 'ui/components.js', 'ui/style.css', 'ui/tokens.css', 'ui/controls.css',
    'ui/connection.css', 'ui/remote.css', 'ui/dialogs.css', 'ui/files.css', 'ui/diagnostics.css', 'ui/mark.svg', 'ui/stop.html', 'ui/stop.css',
    'ui/protocol.js','ui/recovery.js', 'ui/surfaces.js', 'ui/reconnect.js', 'ui/file-channel.js', 'ui/files.js','ui/transfer-view.js', 'ui/display-profile.js','ui/viewport.js','ui/feedback.js', 'ui/stats.js', 'ui/diagnostics.js', 'ui/deck.js', 'ui/pair.js', 'ui/quality.js', 'ui/controls.js', 'ui/agent.svg', 'ui/shell.js', 'ui/client.js',
    'node_modules/ws/package.json', 'node_modules/ws/LICENSE', 'node_modules/ws/index.js',
    'node_modules/ws/browser.js', 'node_modules/ws/wrapper.mjs'
  ]
  for (const file of fs.readdirSync(join(root, 'node_modules/ws/lib'))) {
    if (/^[a-z-]+\.js$/.test(file)) files.push('node_modules/ws/lib/' + file)
  }
  for (const file of files) {
    const from = join(root, file)
    const to = join(dir, file)
    if (!fs.lstatSync(from).isFile() || fs.realpathSync(from) !== from) {
      throw new Error('Expected a regular file within the project: ' + file)
    }
    fs.mkdirSync(dirname(to), { recursive: true })
    fs.copyFileSync(from, to)
  }
  if(windows){
    const proof=require('node:crypto').createHash('sha256').update(fs.readFileSync(join(root,'native/bin/mcp.exe'))).digest('hex')
    fs.writeFileSync(join(dir,'src/agent/mcp.sha256'),proof)
  }
  return files
}

async function makeIcon(work) {
  const image = size => sharp(join(root, 'ui/mark.svg'), { density: 576 })
    .resize(size, size).ensureAlpha().png()
  const icon = join(work, name + (windows ? '.ico' : '.icns'))
  if (!windows) {
    const set = join(work, name + '.iconset')
    fs.mkdirSync(set)
    for (const size of [16, 32, 128, 256, 512]) {
      const base = join(set, 'icon_' + size + 'x' + size)
      await image(size).toFile(base + '.png')
      await image(size * 2).toFile(base + '@2x.png')
    }
    run('/usr/bin/iconutil', ['-c', 'icns', '-o', icon, set])
    return icon
  }

  // ICO directory entries contain offsets to individual PNG images.
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  const images = [header]
  for (const [i, size] of sizes.entries()) {
    const bytes = await image(size).toBuffer()
    const pos = 6 + 16 * i
    header[pos] = header[pos + 1] = size === 256 ? 0 : size
    header.writeUInt16LE(1, pos + 4)
    header.writeUInt16LE(32, pos + 6)
    header.writeUInt32LE(bytes.length, pos + 8)
    header.writeUInt32LE(offset, pos + 12)
    images.push(bytes)
    offset += bytes.length
  }
  fs.writeFileSync(icon, Buffer.concat(images))
  return icon
}

function makeInstaller(folder, icon) {
  const locations = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean)
  const compiler = process.env.ISCC || locations.flatMap(base => ['Inno Setup 6', 'Inno Setup 7']
    .map(dir => join(base, dir, 'ISCC.exe'))).find(file => fs.existsSync(file)) || 'ISCC.exe'
  run(compiler, ['/Qp', '/DVersion=' + pkg.version, '/DSource=' + folder, '/DAppIcon=' + icon,
    '/O' + dist, join(__dirname, 'setup.iss')])
  if (!fs.statSync(join(dist, name + '-Setup-x64.exe')).size) throw new Error('Empty installer')
}

async function main() {
  if (!(windows && process.arch === 'x64') &&
      !(process.platform === 'darwin' && ['x64', 'arm64'].includes(process.arch))) {
    throw new Error('Package on Windows x64 or macOS x64/arm64 with matching Node.js architecture')
  }
  fs.mkdirSync(dist, { recursive: true })
  if (!fs.lstatSync(dist).isDirectory()) throw new Error('dist must be a directory')
  const work = fs.mkdtempSync(join(dist, '.stage-'))
  try {
    run(process.execPath, ['native/build.cjs'])
    const dir = join(work, 'app')
    const files = stage(dir)
    const icon = await makeIcon(work)
    const [folder] = await packager({
      name, dir, out: dist, arch: process.arch, platform: process.platform, icon,
      electronVersion: pkg.devDependencies.electron, appVersion: pkg.version,
      appBundleId: 'io.github.slldyd2077.lumadesk', appCategoryType: 'public.app-category.productivity',
      asar: {unpackDir:join('native','bin')}, prune: false, overwrite: true,
      protocols: [{ name: 'LumaDesk invitation', schemes: ['lumadesk'] }],
      extendInfo: {
        NSLocalNetworkUsageDescription: 'Connect with an invitation or check availability of computers you have explicitly paired.',
        NSAccessibilityUsageDescription: 'Apply keyboard and pointer input during remote control sessions you approve.',
        NSScreenCaptureUsageDescription: 'Share approved displays during an authorized remote session.'
      },
      win32metadata: { CompanyName: pkg.author, FileDescription: pkg.description }
    })
    const app = join(folder, name + '.app')
    const archive = windows ? join(folder, 'resources', 'app.asar') : join(app, 'Contents', 'Resources', 'app.asar')
    const runtime=archive+'.unpacked'
    for (const file of files) {
      const candidate=extractFile(archive,join(file))
      if(file==='package.json'){
        // Packager omits development-only fields from the archive manifest.
        const {scripts,devDependencies,private:privatePackage,...runtimeManifest}=pkg
        require('node:assert/strict').deepEqual(JSON.parse(candidate),runtimeManifest)
      }else if (!candidate.equals(fs.readFileSync(join(root,file)))) throw new Error('Mismatched runtime file: ' + file)
    }
    for(const binary of [helper,vaultHelper,updateHelper]){
      if(!fs.statSync(join(runtime,binary)).isFile())throw Error('Missing helper '+binary)
    }
    await flipFuses(windows?join(folder,name+'.exe'):app,{
      version:FuseVersion.V1,
      [F.RunAsNode]:false,
      [F.EnableNodeOptionsEnvironmentVariable]:false,
      [F.EnableNodeCliInspectArguments]:false,
      [F.EnableEmbeddedAsarIntegrityValidation]:true,
      [F.OnlyLoadAppFromAsar]:true
    })
    if (windows) {
      const consoleEntry=join(folder,'LumaDesk-MCP.exe')
      const bridge=join(root,'native','bin','mcp.exe')
      fs.copyFileSync(bridge,consoleEntry,fs.constants.COPYFILE_EXCL)
      if(!fs.readFileSync(consoleEntry).equals(fs.readFileSync(bridge)))throw Error('Mismatched Windows MCP launcher')
      if(require('node:crypto').createHash('sha256').update(fs.readFileSync(consoleEntry)).digest('hex')!==
        extractFile(archive,join('src','agent','mcp.sha256')).toString())throw Error('Mismatched launcher fingerprint')
      makeInstaller(folder, icon)
    } else {
      // Local development signature. Distribution requires a separate Developer ID and notarization.
      const sign = target => run('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', target])
      sign(join(runtime, helper))
      sign(join(runtime, vaultHelper))
      sign(join(runtime, updateHelper))
      run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app])
      run('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', app])
    }
    console.log('Packaged', folder)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
