<p align="center">
  <strong><a href="AGENTS.md">Agent setup</a></strong> ·
  <a href="install.json">install.json</a> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

![LumaDesk · Remote desktop for computer use](docs/brand/hero.svg)

<p align="center">
  <b>One remote window for you and your AI agent.</b><br>
  Connect Windows and Mac in either direction. The person sharing stays in control.
</p>

## Ask your agent to install

Copy this into your agent on the computer you want to set up.

```text
Install LumaDesk for me.
Follow AGENTS.md in this repo
github.com/Slldyd2077/LumaDesk
Verify the version and stop.
Do not start screen sharing.
```

### Download directly

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/LumaDesk-Setup-x64.exe"><img src="docs/brand/windows.svg" width="236" alt="Windows x64 · EXE"></a>
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/LumaDesk-macOS-arm64-0.3.0.zip"><img src="docs/brand/macos.svg" width="236" alt="macOS · Apple silicon · ZIP"></a>
</p>

**[Preview 0.3.0](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.3.0-preview.2)** · Private downloads require GitHub access. LumaDesk has no sign-in. The Windows installer is unsigned. The Mac app is ad hoc signed and has not been notarized.

<details>
<summary><b>One command from a checkout, including offline installs</b></summary>

The [installers](AGENTS.md) recognize an existing install and verify the SHA-256 in [install.json](install.json). No build tools required.

**Windows · PowerShell**

```powershell
powershell.exe -NoProfile -File .\scripts\install.ps1
```

**macOS · Terminal**

```bash
bash scripts/install.sh
```

Already transferred the package? Append `-Package "path to installer"` on Windows or `--package "path to archive"` on Mac.

</details>

## Make the first connection

1. **On the computer to share**, select **Create invitation** and send the five-minute link privately. On separate networks, first choose **Network → Public PeerJS → Apply**. A restricted network may also require [TURN](docs/pairing.md).
2. **On the other computer**, open or paste the link. Check the server and select **Connect**. Compare the six digits over a separate trusted channel.
3. **The host owner selects the displays** and chooses whether to allow control. Start with **Allow viewing only**. To enable input, create a fresh session and choose **Allow control once**.

![The two sides of a LumaDesk session, connect on the left and share on the right](docs/home.png)

> [!TIP]
> The host can stop sharing from the movable strip, with **Ctrl + Alt + Shift + D** on Windows or **⌘ + ⌥ + ⇧ + D** on Mac. Reverse roles by starting a new session from the other computer.

[Local latency results and reproducible test](docs/latency.md) · [Pairing and privacy](docs/pairing.md)

## Keep several computers in view

Connect up to four computers. Each owner selects the displays to share. Only the foreground display accepts input. The other previews target 2 fps. Use **F6**, then an arrow or a number to switch. Compare the display name and scale before typing.

| Task | Start here |
| --- | --- |
| Reconnect without exchanging another link | Ask the host to opt in to **one new request** within five minutes of disconnect. New approval is always required. |
| Find or transfer a file | The host chooses one folder during approval. Search and reveal work without opening files. Two-way transfer needs a separate opt-in. |
| Investigate lag | Open **Connection diagnostics** at top left. Compare capture, send queue, receive buffer, decode and presentation. Export a redacted report. |

[What's supported](docs/features.md) · [Update and retest](docs/retest.md) · [Field trial and corrections](docs/field-note.md)

## Put an agent in the viewer

**Agent focus** keeps the remote picture in place while it hides secondary controls and prioritizes text. **F6** pauses all remote input. Choose **Resume** to continue. In Agent focus, Escape and Mac ⌘D stay local. Use **Esc ↗** for remote Escape. Use **Send text** for composed text, emoji and agents that insert whole strings. Remote paste uses the remote clipboard. For multiline text on Windows, first check that Shift+Enter inserts a new line in the target application.

Try [Skydive on Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) with a task that has an observable result. Open the [offline target](https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/probe.html) on the host and keep the viewer unobstructed.

> Stay inside the remote test page. Click A, E and I once each, in order. Read the six characters beside Code and enter them in Answer. Stop there.

The host should see **3 AEI** and a matching answer. This is a visible-window workflow. Skydive compatibility and the comparison with UU Remote still need paired-device trials. [Run the same experiment](docs/comparison.md).

<details>
<summary><b>Permissions and preview limits</b></summary>

- macOS 13+ on Apple silicon. A Mac host needs screen recording permission. For control it also needs Accessibility under System Settings → Privacy & Security. Reopen the app after changing permissions.
- On Windows x64, use regular user applications. Elevated apps, the secure desktop and UAC prompts stay with the local owner.
- One guest per host. No unattended access, audio or automatic clipboard sync. The agent and the remote guest can see sensitive content. Close it before sharing.
- [How the invitation works](docs/pairing.md) · [Security reporting](SECURITY.md)

</details>

<details>
<summary><b>Build, test and contribute</b></summary>

Use Node.js 22.12+ on the target OS. Mac builds require Xcode command line tools. Windows builds require the .NET Framework 4.x compiler and Inno Setup 6.3+.

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run test:multi
npm run package
```

Run `npm start` for development. The two-client test uses WebRTC, synthetic video and dry-run input helpers. For layout checks run `npx playwright install chromium` and `node test/layout.cjs`. With the 0.1.2 tag present, `node test/compat.cjs` runs the cross-version browser fixtures.

[Viewer](ui/client.js) · [Signaling](signaling/server.cjs) · [Native input](native/index.cjs) · [Windows checks](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml) · [Contributing](CONTRIBUTING.md)

</details>

---

<p align="center"><a href="LICENSE">Apache 2.0</a> &nbsp; · &nbsp; <a href="docs/pairing.md">Privacy</a> &nbsp; · &nbsp; <a href="https://github.com/Slldyd2077/LumaDesk/actions/workflows/install.yml">Installer checks</a> &nbsp; · &nbsp; <a href="README.zh-CN.md">简体中文</a></p>
