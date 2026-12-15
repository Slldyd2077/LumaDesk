# LumaDesk

[English](README.md) · [下载预览版](https://github.com/Slldyd2077/LumaDesk/releases) · [配对与隐私](docs/pairing.zh-CN.md) · [真机对测](docs/comparison.zh-CN.md)

让 Windows 和 Mac 互相查看和操作主屏幕。分享一次性邀请，双方核对六位数字，被控端决定本次能否使用键鼠。两端都无需注册账号。

![LumaDesk 中文首页，可粘贴邀请或共享这台电脑](docs/home.zh-CN.png)

## 第一次连接

1. 两台电脑都安装[预览版](https://github.com/Slldyd2077/LumaDesk/releases)，按 **SHA256SUMS** 核对文件。Windows x64 安装包尚未签名，Apple 芯片版仅作本地临时签名，未经 Apple 公证。请遵守所在组织的软件使用规则。
2. 在同一可信局域网内，被控电脑点「创建邀请」，私下发给另一方。链接五分钟内有效。系统询问时，允许本地网络访问。
3. 主控电脑打开链接，或将它粘贴进「一次性邀请」。检查服务器地址，点「连接」。双方通过另一条可信渠道核对六位数字，有疑问就拒绝。
4. 首次建议选「仅允许查看」。需要键鼠时重新发起连接，被控端选择「允许本次键鼠控制」。对方能看到整个主屏幕，分享前请关闭敏感窗口并暂停通知。
5. 被控端可以拖动顶部提示条避开操作目标，随时点「断开」。Windows 也可以按 **Ctrl + Alt + Shift + D**，Mac 按 **⌘ + ⌥ + ⇧ + D**。要换方向，断开后从另一台电脑创建邀请。

| 被控系统 | 准备工作 |
| --- | --- |
| Windows x64 | 使用普通用户权限运行 LumaDesk 和目标应用。安全桌面、UAC 确认和高权限窗口不在控制范围内。 |
| macOS | 在「系统设置 → 隐私与安全性」里打开屏幕录制权限。允许键鼠控制还需「辅助功能」权限。改完后重新打开应用。 |

跨网络时，被控端先选「网络设置 → PeerJS 公共配对 → 应用」，再创建邀请。隐私与自建说明请看[信令与 TURN 中继](docs/pairing.zh-CN.md)。信令服务帮助双方建立连接，部分网络还需要媒体中继。

## 让人和智能体使用同一扇远程窗口

- 看小字选「清晰」，滚动页面可切到「流畅」。工具栏固定在视频外，能获取数据时会显示网络往返时间、实际解码帧率和编码格式。
- 「智能体专注」优先显示清晰文字并收起次要工具，画面位置保持不变。点击画面后使用键盘。按 **F6** 回到本地工具栏，部分 Mac 需要按 **fn + F6**。跨系统默认交换 Command 和 Ctrl。需要中文、表情或输入法时用「发送文字」。远端复制、粘贴只使用远端剪贴板。
- 使用 [Mac 版 Skydive](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) 时，保持远程窗口完整可见，把智能体面板移到旁边。先在被控端打开[离线测试页](docs/probe.html)，让它依次点击 A、E、I 各一次，再把「读数」填进「答案」。双方全程观察，智能体的停止按钮与被控端断开按钮独立生效。

**预览版范围**　每次连接一名访客、一个主屏幕。暂不支持无人值守、音频、传文件或自动同步剪贴板。界面与传输使用 Electron 和 WebRTC，macOS 用 Swift 调用 Quartz，Windows 用 C# 调用 SendInput。通过可见窗口适配智能体，不依赖 Skydive SDK。Skydive 与 UU 远程的真机对照尚待完成，详见[双机对测方法](docs/comparison.zh-CN.md)。

## 构建与验证

使用 Node.js 22.12 以上版本和 npm。在目标系统上构建。Mac 需要 Xcode 命令行工具，Windows x64 需要 .NET Framework 4.x 编译器与 Inno Setup 6.3 或更高版本。

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run package
```

运行 `npm start` 启动开发版。端到端测试启动两份隔离的 Electron 客户端，使用合成视频和真实 WebRTC，原生键鼠助手只演练。布局验收先运行 `npx playwright install chromium`，再运行 `node test/layout.cjs`。[Windows 自动验证](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml)在独立运行器中安装、启动并卸载打包后的程序。

## 项目入口

- [窗口与传输](ui/client.js) · [邀请协议](ui/protocol.js) · [原生输入](native/index.cjs) · [信令服务](signaling/server.cjs)
- [安全问题](SECURITY.md) · [参与开发](CONTRIBUTING.md) · [Apache License 2.0](LICENSE)
