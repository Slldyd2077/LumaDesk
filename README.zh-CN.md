<p align="center">
  <strong><a href="AGENTS.md#中文安装说明">智能体安装</a></strong> ·
  <a href="install.json">安装清单</a> ·
  <a href="README.md">English</a>
</p>

![LumaDesk · 为智能体和人设计的远程桌面](docs/brand/hero.svg)

<p align="center">
  <b>你和智能体，共用一扇远程窗口。</b><br>
  Windows 和 Mac 可以互相操作。谁能看、谁能动手，由共享屏幕的人决定。
</p>

## 让智能体安装

在要安装的电脑上，把下面这段话发给智能体。

```text
请为当前用户安装 LumaDesk。
按照仓库中的 AGENTS.md 操作。
github.com/Slldyd2077/LumaDesk
核对版本后停止，不要开启共享。
```

### 自己下载

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/LumaDesk-Setup-x64.exe"><img src="docs/brand/windows.svg" width="236" alt="Windows x64 · EXE"></a>
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/LumaDesk-macOS-arm64-0.3.0.zip"><img src="docs/brand/macos.svg" width="236" alt="macOS · Apple silicon · ZIP"></a>
</p>

**[预览版 0.3.0](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.3.0-preview.2)** · 下载私有预览版需要 GitHub 仓库访问权。使用应用无需注册账号。Windows 包尚未签名，Mac 版仅有临时签名，未经 Apple 公证。

<details>
<summary><b>在仓库根目录一条命令安装，或使用已下载的文件</b></summary>

[安装助手](AGENTS.md#中文安装说明)会识别现有版本，按[安装清单](install.json)核对 SHA-256。无需安装开发工具。

**Windows · PowerShell**

```powershell
powershell.exe -NoProfile -File .\scripts\install.ps1
```

**macOS · 终端**

```bash
bash scripts/install.sh
```

已经用 UU 等工具传过安装包？在 Windows 命令末尾加 `-Package "安装包路径"`，在 Mac 命令末尾加 `--package "压缩包路径"`。

</details>

## 第一次连接

1. **在要共享的电脑上**点「创建邀请」，把五分钟内有效的链接私下发给对方。如果两台电脑不在同一网络，先选「网络设置 → PeerJS 公共配对 → 应用」。网络受限时可能还需要 [TURN 中继](docs/pairing.zh-CN.md)。
2. **在另一台电脑上**打开或粘贴邀请，检查服务器地址，点「连接」。双方通过另一条可信渠道核对六位数字。
3. **由被控人亲自选屏和批准**。建议先选「仅允许查看」。想试键鼠操作时，重新发起连接，选择「允许本次键鼠控制」。

![LumaDesk 中文界面，左侧连接远程桌面，右侧共享这台电脑](docs/home.zh-CN.png)

> [!TIP]
> 被控端随时可以在浮动提示条上点「断开」。Windows 快捷键是 **Ctrl + Alt + Shift + D**，Mac 是 **⌘ + ⌥ + ⇧ + D**。想换个方向操作，断开后从另一台电脑创建邀请即可。

[本机延迟实测与复现方法](docs/latency.zh-CN.md) · [配对与隐私](docs/pairing.zh-CN.md)

## 一扇窗口里切换多台电脑

最多可同时连接四台电脑，每位机主自行选择共享屏幕。只有前台目标接收输入，后台预览以每秒两帧为目标。按 **F6** 后，用方向键或数字键切换。输入前请先核对显示器名称和缩放。

| 想做什么 | 从这里开始 |
| --- | --- |
| 不再来回复制链接 | 被控人可以勾选「断开后五分钟内，允许对方再次请求一次」。每次重连仍须重新批准。 |
| 找文件或传文件 | 被控人在批准时选一个文件夹。查找和定位不会打开文件，双向传输需要另外勾选。 |
| 排查卡顿 | 点击左上角的连接状态，分别查看采集、发送排队、接收缓冲、解码与呈现数据，可导出脱敏报告。 |

[功能与限制](docs/features.zh-CN.md) · [更新与复测](docs/retest.zh-CN.md) · [实测记录及更正](docs/field-note.zh-CN.md)

## 让智能体试一次

「智能体专注」会收起次要工具，让文字优先保持清晰，画面位置不变。按 **F6** 暂停远程输入，点「继续」后恢复。专注模式下 Esc 和 Mac 的 ⌘D 留在本机，要发到远端请点 **Esc ↗**。需要输入中文、表情，或智能体要一次写入整段内容时，请用「发送文字」。远端粘贴使用远端剪贴板。向 Windows 发送多行文字前，请确认目标应用用 Shift+Enter 换行。

使用 [Mac 版 Skydive](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) 时，可以先做一道能当场核对的测试。请在被控端打开[离线测试页](https://github.com/Slldyd2077/LumaDesk/releases/download/v0.3.0-preview.2/probe.html)，保持远程窗口完整可见，再把下面的任务交给智能体。

> 只在远程测试页内操作。依次点击 A、E、I 各一次，把「读数」旁的六个字符填入「答案」。填完就停。

被控端应显示 **3 AEI**，答案应与读数完全相同。智能体通过可见窗口操作。Skydive 的实际表现和与 UU 远程的差异，仍需在两台真机上验证。[查看对测方法](docs/comparison.zh-CN.md)。

<details>
<summary><b>系统权限与预览版范围</b></summary>

- 支持配备 Apple 芯片且运行 macOS 13 或更高版本的 Mac。Mac 作为被控端时需要屏幕录制权限，允许操作还需在「系统设置 → 隐私与安全性」中打开「辅助功能」。修改权限后请重新打开应用。
- Windows x64 请使用普通用户权限运行目标应用。高权限窗口、安全桌面和 UAC 提示由本机用户处理。
- 每台被控电脑仅允许一名访客。暂不支持无人值守、音频或自动同步剪贴板。访客和智能体都能看见共享内容，请提前关闭敏感窗口。
- [邀请机制与隐私](docs/pairing.zh-CN.md) · [报告安全问题](SECURITY.md)

</details>

<details>
<summary><b>构建、测试与贡献代码</b></summary>

在目标系统上使用 Node.js 22.12 或更高版本。Mac 需要 Xcode 命令行工具。Windows 需要 .NET Framework 4.x 编译器和 Inno Setup 6.3 或更高版本。

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run test:multi
npm run package
```

运行 `npm start` 启动开发版。双客户端测试使用真实 WebRTC、合成画面和只演练的键鼠助手。检查布局时先运行 `npx playwright install chromium`，再运行 `node test/layout.cjs`。仓库包含 0.1.2 的版本标签时，可用 `node test/compat.cjs` 做跨版本浏览器回归。

[远程窗口](ui/client.js) · [信令服务](signaling/server.cjs) · [原生输入](native/index.cjs) · [Windows 验证](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml) · [参与开发](CONTRIBUTING.md)

</details>

---

<p align="center"><a href="LICENSE">Apache 2.0</a> &nbsp; · &nbsp; <a href="docs/pairing.zh-CN.md">隐私</a> &nbsp; · &nbsp; <a href="https://github.com/Slldyd2077/LumaDesk/actions/workflows/install.yml">安装验证</a> &nbsp; · &nbsp; <a href="README.md">English</a></p>
