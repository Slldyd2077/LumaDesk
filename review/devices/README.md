# Paired devices · 已配对设备

[Design review](../../docs/device-trust.md) · [设计评审](../../docs/device-trust.zh-CN.md) · [Regression tests](../../test/paired-devices.test.cjs)

**Simulation only · 仅用于模拟**<br>
The lab runs two fictional devices in a sandboxed review window. It has no network transport, input helper, clipboard, screen capture, OS key store or file permission. The desktop packager excludes this directory. Closing the lab discards every simulated credential.

模拟器使用两台虚构电脑，只有演示用的文本画面。独立进程不连接外部服务，不使用真实屏幕、系统键鼠、剪贴板、系统密钥库或文件授权。桌面安装包不包含本目录。关闭模拟器后销毁全部模拟凭据。

## Run locally · 本地查看

From the review branch, use the repository root with Node.js 22.12+ and its pinned development dependencies.<br>
检出审查分支后，在仓库根目录用 Node.js 22.12 以上版本运行。命令只启动开发演示。

```sh
npm ci
npm run review:devices
```

| Step | English | 中文 |
| --- | --- | --- |
| 1 | On Atlas choose the displays, control and optional agent permission. Create a pairing offer. | 在 Atlas 上选屏。键鼠控制、智能体连接都默认关闭，按需选择后点「发起长期配对」。 |
| 2 | On Orchid, request pairing. Compare the direction, six digits, fingerprints and rights. Each owner checks and approves separately. | 在 Orchid 上请求配对。核对两端的方向、六位数字、指纹与权限。两端分别勾选确认并批准。 |
| 3 | Restart both simulated devices. On Orchid, click Connect once. Host approval is no longer needed for the authorized scope. | 分别模拟重启。在 Orchid 点一次「一键连接」，已授权范围内不再要求 Atlas 批准。 |
| 4 | Disconnect, then try the agent button. Switch screens and send test text. A view-only pairing cannot send input. | 断开后验证智能体入口，切屏并发送测试文本。仅观看配对无法输入。 |
| 5 | Use Stop on Atlas. Resume there. Toggle offline, restore connectivity and reconnect manually. | 在 Atlas 停止控制，检查暂停状态，再从 Atlas 恢复。模拟离线后恢复，需重新点一次连接。 |
| 6 | Revoke on either side while the other is offline. Bring it back and confirm both cards disappear. Reverse direction with a new grant. | 一端离线时在另一端撤销，对端恢复后检查两侧配对卡都已移除。反向控制需要新授权。 |

## Automation · 自动化

```sh
node --test test/paired-devices.test.cjs
npm run test:devices
npx playwright install --only-shell chromium
npm run test:paired-rtc
```

The logic suite checks signatures, one-use challenges, role boundaries, revocation, stale input and a fresh process reading encrypted mock records. The UI test uses a hidden review window and the same local consent controls. The harness can exercise both buttons because both endpoints are synthetic. It must never be reused to approve a real host.

逻辑测试包括双方签名、一次性挑战、权限边界、撤销、迟到消息和新进程读回模拟记录。界面测试操作隐藏的演示窗口，仅在仿真环境里模拟双方确认。禁止把测试脚本用于真实机主授权。

The separate [WebRTC test](../../test/paired-rtc.cjs) uses synthetic frames and local UDP loopback. It checks that the mutual handshake binds an encrypted offer and answer, a test input reaches only the authorized endpoint, and revoking access closes the video and data paths. The review window itself stays offline.

独立的 [WebRTC 测试](../../test/paired-rtc.cjs)只使用合成画面与 UDP 本机回环。测试会将加密的会话描述绑定到本次握手，检查仅授权端收到模拟输入，并验证撤销同时关闭画面与数据通道。演示窗口本身保持离线。

- [Authority](authority.cjs) checks consent, scope, session proofs and revocation. / 校验配对、范围、会话和撤销。
- [Simulator](simulator.cjs) owns two separate endpoints and explicit agent operations. / 维护两个独立设备和受限的智能体操作。
- [Memory vault](vault.cjs) substitutes for OS-backed key storage. / 仅用内存模拟系统密钥保管。
- [Review window](run.cjs) denies network requests and media permissions. / 禁止远程网络请求和媒体权限。
