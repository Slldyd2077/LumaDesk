# LumaDesk

[简体中文](README.zh-CN.md) · [Download a preview](https://github.com/Slldyd2077/LumaDesk/releases) · [Pairing and privacy](docs/pairing.md) · [Device trials](docs/comparison.md)

Share a Windows or Mac desktop for one supervised session. Send a private invitation, compare six digits, and choose who can use the mouse and keyboard. Either machine can take either role. No account is required.

![LumaDesk home with an invitation field and a share button](docs/home.png)

## First connection

1. Install the [preview](https://github.com/Slldyd2077/LumaDesk/releases) on both computers. Check the download against **SHA256SUMS**. The Windows x64 installer is unsigned. The Apple silicon app is ad hoc signed, without Apple notarization. Follow your organization's software policy.
2. On a trusted LAN, select **Create invitation** on the computer you want to share. Copy the link privately. Invitations expire in five minutes. Allow local network access if prompted.
3. Open the link on the other computer or paste it in **One-time invitation**. Check the server address and select **Connect**. Compare both codes over a separate trusted channel. Decline if anything looks wrong.
4. On the host, start with **Allow viewing only**. To try input, start a new session and choose **Allow control once**. The guest sees the entire primary display. Close sensitive windows and silence notifications first.
5. Drag the host's stop strip out of the way if needed. End the session there, or press **Ctrl + Alt + Shift + D** on Windows or **⌘ + ⌥ + ⇧ + D** on macOS. To reverse direction, disconnect and create an invitation from the other computer.

| Host | Requirements |
| --- | --- |
| Windows x64 | Run both LumaDesk and the target app as an ordinary user. Secure desktop, UAC and elevated windows are outside the control model. |
| macOS | In **System Settings → Privacy & Security**, allow screen recording and, for control, Accessibility. Reopen the app after changing permissions. |

To pair across networks, the host selects **Network → Public PeerJS → Apply** before creating the link. For privacy and self-hosting, see [signaling and TURN](docs/pairing.md). A reachable signaling service introduces the peers. Some networks also need a media relay.

## Operating the viewer

- Select **Detail** for small text or **Motion** for scrolling. The toolbar stays outside the video. Network RTT, decoded frame rate and codec are shown when available.
- Use **Agent focus** to prioritize readable text and hide secondary tools without moving the picture. Focus the picture to send keystrokes. **F6** (sometimes **fn + F6**) returns focus to the toolbar. Cross-platform sessions swap Command and Ctrl by default. Use **Send text** for Unicode or text composed with an IME. Remote copy and paste use the remote clipboard.
- For a visible computer-use agent such as [Skydive on Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), keep the viewer visible, put the agent panel beside it and start with the [offline target](docs/probe.html). Ask it to click A, E and I once each, then enter the displayed code. Observe both screens. The agent's Stop control and the host disconnect are independent.

**Preview boundaries.** One screen and one guest per session. No unattended service, audio, file transfer or automatic clipboard synchronization. The desktop application uses Electron and WebRTC with a Swift/Quartz helper on macOS and a C#/SendInput helper on Windows. There is no Skydive SDK dependency. Physical-device results with Skydive and UU Remote are pending. [Reproduce the comparison](docs/comparison.md).

## Build and verify

Use Node.js 22.12+ with npm. Packaging requires Xcode command line tools on macOS or the .NET Framework 4.x compiler and Inno Setup 6.3+ on Windows x64. Build on the target OS.

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run package
```

Run `npm start` for development. The end-to-end test runs two isolated Electron profiles with synthetic video, real WebRTC and native input in dry-run mode. For layout tests, run `npx playwright install chromium` and `node test/layout.cjs`. [Windows CI](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml) installs, launches and removes the packaged app on an isolated runner.

## Project

- [Viewer and transport](ui/client.js) · [Invitation format](ui/protocol.js) · [Native input](native/index.cjs) · [Signaling server](signaling/server.cjs)
- [Report a security issue](SECURITY.md) · [Contribute](CONTRIBUTING.md) · [Apache License 2.0](LICENSE)
