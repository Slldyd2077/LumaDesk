<p align="center">
  <strong><a href="AGENTS.md">Agent setup</a></strong> &nbsp;·&nbsp;
  <a href="#first-connection">Quick start</a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

![LumaDesk · Remote desktop for computer use](docs/brand/hero.svg)

<p align="center">
  <strong>One window. Up to four computers.</strong><br>
  Control Windows and Mac desktops yourself or with an agent like Skydive.
</p>

<p align="center">
  <a href="docs/pairing.md"><img alt="WebRTC" src="docs/brand/webrtc.svg" width="82"></a>
  <a href="install.json"><img alt="SHA-256" src="docs/brand/integrity.svg" width="86"></a>
  <a href="LICENSE"><img alt="Apache 2.0" src="docs/brand/license.svg" width="98"></a>
</p>

## Install with an agent

Paste this into your agent on the target computer, or download the app below.

```text
Install LumaDesk for this user.
github.com/Slldyd2077/LumaDesk
Follow the repo’s AGENTS.md.
Verify the version, then stop.
Do not start sharing.
```

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/LumaDesk-Setup-x64.exe"><img src="docs/brand/windows.svg" alt="Download Windows x64 installer" width="236"></a>
  &nbsp;
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/LumaDesk-macOS-arm64-0.8.0.zip"><img src="docs/brand/macos.svg" alt="Download macOS archive for Apple silicon" width="236"></a>
</p>

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.8.0-preview.1"><strong>Preview 0.8.0</strong></a> &nbsp;·&nbsp;
  <a href="install.json">SHA-256</a> &nbsp;·&nbsp;
  <a href="docs/retest.md">Rollback guide</a>
</p>

Download and use LumaDesk without an account. The Windows installer is unsigned. The Mac app is ad hoc signed and has not been notarized.

<details>
<summary><strong>Install from a checkout or a local package</strong></summary>

From the repository root, run the command for your platform. The [installer](AGENTS.md) checks for an existing installation and verifies the package against [install.json](install.json). No compiler or Node.js required.

**Windows x64 · PowerShell**

```powershell
powershell.exe -NoProfile -File .\scripts\install.ps1
```

**Apple silicon · macOS 13 or later**

```sh
bash scripts/install.sh
```

If you already have the package, append `-Package "path to installer"` on Windows or `--package "path to archive"` on Mac. To verify without installing, add `-VerifyOnly` or `--verify-only`, respectively. Leave any operating system approval to the device owner.

</details>

## Inside a session

<p align="center">
  <a href="#switch-displays"><img src="docs/brand/devices.svg" width="250" alt="Switch displays"></a>
  &nbsp;
  <a href="#agent-focus"><img src="docs/brand/agent.svg" width="250" alt="Use Agent focus"></a>
  &nbsp;
  <a href="#find-and-transfer-files"><img src="docs/brand/files.svg" width="250" alt="Find and transfer files"></a>
</p>

### First connection

**Your own computers** · Select **Add device** on each computer. Share a private pairing link, choose permissions in each direction and compare the eight digits and fingerprints. Both owners confirm once. Pairing saves the device without sharing the screen. Next time, select **Connect** on an available device. [Pairing, pause and removal](docs/device-trust.md) · [Device privacy](docs/privacy.md)

**Temporary help** · Use the invitation flow below for a single session.

1. **Create an invitation.** On the computer you want to share, select **Create invitation**. Send the five-minute link privately.
2. **Check the code.** On the other computer, paste the link, check the server and select **Connect**. Compare the six digits over a separate trusted channel.
3. **Choose what to share.** The person sharing selects the displays and chooses **Allow viewing only** or **Allow control once**. Start a new session to change roles or move from viewing to control.

> [!TIP]
> If the computers are on different networks, the host can select **Network → Public PeerJS → Apply** before creating an invitation. Some networks also need a [TURN relay](docs/pairing.md).

<details>
<summary><strong>Home screen, permissions and reconnecting</strong></summary>

![Share this computer on the left or join an invitation on the right](docs/home.png)

- **Mac host** · Allow screen recording in **System Settings → Privacy & Security**. Control also needs Accessibility. Reopen the app after changing permissions.
- **Windows host** · Use ordinary user applications. Elevated apps, UAC prompts and the secure desktop stay with the local owner.
- **Temporary return request** · The host can allow one more request within five minutes of disconnecting. The next connection still needs a new code and fresh approval.

</details>

### Switch displays

Watch a build on one machine while you review the result on another. Connect up to four computers, each sharing up to four approved displays. Background previews target 2 fps. Only the selected display accepts input.

| Action | Shortcut |
| :--- | :--- |
| Pause remote input | <kbd>F6</kbd> · Select **Resume** to continue |
| Switch displays | <kbd>F6</kbd> then <kbd>←</kbd> or <kbd>→</kbd>, or use the number on a preview |
| Stop sharing on Windows | <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>D</kbd> |
| Stop sharing on Mac | <kbd>⌘</kbd> + <kbd>⌥</kbd> + <kbd>⇧</kbd> + <kbd>D</kbd> |

The host can also disconnect from the floating strip. After switching, check the device name and display number, then click the intended field before typing.

### Agent focus

**Agent focus** hides secondary controls without moving the picture. Escape and Mac <kbd>⌘</kbd> + <kbd>D</kbd> stay local. Use **Esc ↗** to send Escape to the host.

For [Skydive on Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), keep the viewer visible. Open the [offline test page](https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/probe.html) on the host and try this prompt.

> Stay inside the remote test page. Click A, E and I once each, in order. Read the six characters beside Code and type them into Answer. Stop there.

Check the host for **3 AEI** and an exact match. To measure Skydive’s success rate or compare it with UU Remote, repeat the task using the [paired trial guide](docs/comparison.md).

<details>
<summary><strong>Type text and Windows paths reliably</strong></summary>

- Select **Send text** for composed text, emoji or a full string. Remote paste reads the remote clipboard. For multiline Windows input, first verify that Shift+Enter inserts a line break in the target app.
- With a Windows host, open **Shortcuts → Focus address bar**. Check the caret, choose **Send a path…**, then verify the path before pressing Enter. A delivery receipt alone cannot confirm which field received it.

</details>

**[Connect as an agent](docs/agent-devices.md)** · Use the device’s **Manage** control and select **Connect as agent**. The host must have explicitly allowed independent agents. A human owner handles approval and permission changes.

[Structured tools and local MCP](docs/mcp.md) · The 0.8 preview includes 22 tools. MCP is off by default. The owner confirms the client, device and allowed operations locally.

### Find and transfer files

The host can share a single folder for filename searches. Compare the path, size and modification time, then reveal the match in the file manager without opening it.

**[Send or receive with an agent](docs/agent-files.md)** · Click **Transfer** or press **F6** followed by **F**. Select a direction and check the destination before using the button beside a file.

For transfers, the host grants separate permission and the viewer chooses a local folder. A transfer completes after the file is saved and both SHA-256 digests match. Switching displays pauses the queue. Temporary invitations cannot resume across sessions. After a network interruption on paired devices, keep both apps open and reconnect within 15 minutes. Select the same folders and file to check whether a verified partial transfer can continue.

> [!IMPORTANT]
> Folder access limits the file panel. A guest with keyboard and mouse control can still operate apps with the host user's privileges. Share only with trusted people and close sensitive content first.

## Project guide

| I want to… | Start here |
| :--- | :--- |
| Check supported workflows | [Features and limits](docs/features.md) · [Pairing and privacy](docs/pairing.md) |
| Investigate lag | Open **Connection diagnostics** at the top left, then see [latency tests](docs/latency.md) and [field notes](docs/field-note.md) |
| Repeat a test | [Device comparison](docs/comparison.md) · [Update and retest](docs/retest.md) |
| Review the code | [Viewer](ui/client.js) · [Signaling](signaling/server.cjs) · [Native input](native/index.cjs) |

Each host accepts one guest. A saved device can reconnect within its grant while the host app is running and the desktop is unlocked. Background presence and opening at login are opt-in. Audio is not shared. See [optional clipboard exchange](docs/clipboard.md).

[What changed](CHANGELOG.md) · [Acceptance matrix](docs/acceptance.md) · [Design system](docs/design.md) · [Privacy and security boundaries](docs/privacy.md)

## Build and verify

<details>
<summary><strong>Development setup, tests and packaging</strong></summary>

Use Node.js 22.13+ on the target OS. Mac builds require Xcode command line tools. Windows builds require the .NET Framework 4.x compiler and Inno Setup 6.3+.

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run test:multi
npm run test:paired-app
npm run package
```

Run `npm start` for development. The end-to-end tests use WebRTC, synthetic video and dry-run input helpers. For layout tests, run `npx playwright install chromium` and `node test/layout.cjs`. With the 0.1.2 tag present, run `node test/compat.cjs` for cross-version browser fixtures.

[Windows checks](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml) · [Installer checks](https://github.com/Slldyd2077/LumaDesk/actions/workflows/install.yml)

</details>

---

<p align="center">
  <a href="CONTRIBUTING.md">Contribute</a> &nbsp;·&nbsp;
  <a href="SECURITY.md">Security</a> &nbsp;·&nbsp;
  <a href="LICENSE">Apache 2.0</a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>
