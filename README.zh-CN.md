<p align="center">
  <strong><a href="AGENTS.md#中文安装说明">智能体安装</a></strong> &nbsp;·&nbsp;
  <a href="#第一次连接">快速上手</a> &nbsp;·&nbsp;
  <a href="README.md">English</a>
</p>

![LumaDesk · 为人和智能体设计的远程桌面](docs/brand/hero.svg)

<p align="center">
  <strong>一扇窗口，最多连接四台电脑。</strong><br>
  在 Windows 和 Mac 之间快速切换，亲自操作或交给 Skydive 等智能体。
</p>

<p align="center">
  <a href="docs/pairing.zh-CN.md"><img alt="WebRTC" src="docs/brand/webrtc.svg" width="82"></a>
  <a href="install.json"><img alt="SHA-256" src="docs/brand/integrity.svg" width="86"></a>
  <a href="LICENSE"><img alt="Apache 2.0" src="docs/brand/license.svg" width="98"></a>
</p>

## 让智能体安装

在目标电脑上把这段话发给智能体，也可以直接下载下方的安装包。

```text
请为当前用户安装 LumaDesk。
github.com/Slldyd2077/LumaDesk
按仓库中的 AGENTS.md 操作。
核对版本后停止，不要开启共享。
```

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/LumaDesk-Setup-x64.exe"><img src="docs/brand/windows.svg" alt="下载 Windows x64 安装程序" width="236"></a>
  &nbsp;
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/LumaDesk-macOS-arm64-0.8.0.zip"><img src="docs/brand/macos.svg" alt="下载 Apple 芯片 Mac 压缩包" width="236"></a>
</p>

<p align="center">
  <a href="https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.8.0-preview.1"><strong>预览版 0.8.0</strong></a> &nbsp;·&nbsp;
  <a href="install.json">SHA-256 校验值</a> &nbsp;·&nbsp;
  <a href="docs/retest.zh-CN.md">更新与回退</a>
</p>

无需注册即可下载和使用。Windows 安装包未签名，Mac 版仅有临时签名，未经 Apple 公证。

<details>
<summary><strong>用命令安装，或使用已下载的安装包</strong></summary>

在仓库根目录运行对应平台的命令。[安装助手](AGENTS.md#中文安装说明)会检查已装版本，并根据[安装清单](install.json)验证文件。无需安装编译器或 Node.js。

**Windows x64 · PowerShell**

```powershell
powershell.exe -NoProfile -File .\scripts\install.ps1
```

**Apple 芯片 Mac · macOS 13 或更高版本**

```sh
bash scripts/install.sh
```

已有安装包时，Windows 命令末尾加 `-Package "安装包路径"`，Mac 加 `--package "压缩包路径"`。只想校验文件时，分别加 `-VerifyOnly` 或 `--verify-only`。系统弹出授权提示时，请机主本人决定是否继续。

</details>

## 远程操作

<p align="center">
  <a href="#切换屏幕"><img src="docs/brand/devices.zh-CN.svg" width="250" alt="切换屏幕"></a>
  &nbsp;
  <a href="#智能体专注"><img src="docs/brand/agent.zh-CN.svg" width="250" alt="智能体专注"></a>
  &nbsp;
  <a href="#查找与传输文件"><img src="docs/brand/files.zh-CN.svg" width="250" alt="查找与传输文件"></a>
</p>

### 第一次连接

**连接自己的电脑**　两端都点「添加设备」，私下分享配对链接。机主分别选择允许的方向和权限，核对八位数字与身份指纹。双方确认后保存设备，不自动共享屏幕。以后在在线设备上点一次「连接」即可。[配对、暂停和移除](docs/device-trust.zh-CN.md) · [设备隐私](docs/privacy.zh-CN.md)

**临时帮忙**　只需要协助一次时，使用下面的临时邀请。

1. **创建邀请。** 在要共享的电脑上点「创建邀请」，私下发送链接。邀请五分钟内有效。
2. **核对数字。** 在另一台电脑上粘贴链接，检查服务器地址，点「连接」。双方通过另一条可信渠道核对六位数字。
3. **选屏并授权。** 由共享电脑的机主亲自选择屏幕，再点「仅允许查看」或「允许本次键鼠控制」。要交换角色，或从查看改为控制，请重新发起连接。

> [!TIP]
> 两台电脑不在同一网络时，机主可以先选「网络设置 → PeerJS 公共配对 → 应用」，再创建邀请。部分网络还需要 [TURN 中继](docs/pairing.zh-CN.md)。

<details>
<summary><strong>连接界面、系统权限与重连</strong></summary>

![LumaDesk 中文首页，左侧共享本机，右侧连接远程电脑](docs/home.zh-CN.png)

- **共享 Mac 屏幕**　请在「系统设置 → 隐私与安全性」中允许屏幕录制。允许远端操作还需要「辅助功能」权限。修改后请重新打开应用。
- **共享 Windows 屏幕**　请使用普通用户权限运行目标应用。高权限窗口、UAC 提示和安全桌面由本机用户处理。
- **临时重连**　机主可以允许对方在断开后五分钟内再请求一次。重连时仍须重新核对数字并批准。

</details>

### 切换屏幕

一边看 Windows 上的构建进度，一边在 Mac 上检查页面。每台电脑最多共享四块屏幕，后台预览以每秒两帧为目标。键鼠只控制当前选中的屏幕。

| 操作 | 快捷键 |
| :--- | :--- |
| 暂停远程输入 | 按 <kbd>F6</kbd>，点「继续」恢复 |
| 切换屏幕 | 先按 <kbd>F6</kbd>，再按 <kbd>←</kbd>、<kbd>→</kbd> 或预览上的数字键 |
| Windows 端停止共享 | <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>D</kbd> |
| Mac 端停止共享 | <kbd>⌘</kbd> + <kbd>⌥</kbd> + <kbd>⇧</kbd> + <kbd>D</kbd> |

机主也可以在浮动提示条上点「断开」。切屏后请核对设备名称和屏幕编号，点中目标输入框再打字。

### 智能体专注

「智能体专注」会收起次要控件，保持画面位置不变。<kbd>Esc</kbd> 和 Mac 的 <kbd>⌘</kbd> + <kbd>D</kbd> 留在本机。要向远端发送 Esc，点「Esc ↗」。

想用 [Mac 版 Skydive](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) 试一试？请在被控端打开[离线测试页](https://github.com/Slldyd2077/LumaDesk/releases/download/v0.8.0-preview.1/probe.html)，保持远程窗口完整可见，再把这段话交给它。

> 只在远程测试页内操作。依次点击 A、E、I 各一次，把「读数」旁的六个字符填入「答案」。填完就停。

在被控端检查计数是否为 **3 AEI**，答案是否与读数完全一致。要评估 Skydive 的成功率，或与 UU 远程比较，请按[双机对测方法](docs/comparison.zh-CN.md)重复测试。

<details>
<summary><strong>准确输入中文和 Windows 路径</strong></summary>

- 输入中文、表情或整段文字时，用「发送文字」。远端粘贴使用远端剪贴板。向 Windows 发送多行文字前，请确认目标应用用 Shift+Enter 换行。
- 连接 Windows 后，选「快捷键 → 定位地址栏」。确认光标位置，再用「发送路径…」。检查路径无误后再按回车。收到按键回执只能说明系统已收到输入，仍需确认文字落在正确的输入框里。

</details>

**[智能体使用已配对设备](docs/agent-devices.zh-CN.md)**　打开设备管理，选择「智能体连接」。机主必须预先允许独立智能体访问。配对批准和权限变更由机主本人决定。

[结构化工具与本地 MCP](docs/mcp.zh-CN.md) · 0.8 预览版提供 22 项工具。MCP 默认关闭，需机主在本机确认调用程序、设备和操作范围。

### 查找与传输文件

机主可以指定一个文件夹供你按文件名搜索。对照相对路径、大小和修改时间，就能在文件管理器里定位目标文件，无需打开它。

**[智能体收发指南](docs/agent-files.zh-CN.md)** · 点「收发」，或按 F6 再按 F。选方向后核对目标文件夹，再点文件旁的发送或接收。

收发文件需要机主另外授权，你也需要选择本地目录。文件保存成功且双方 SHA-256 摘要一致后，传输才算完成。切屏会暂停队列。临时会话断开后不能续传。已配对设备意外掉线时，双方保持应用开启，15 分钟内重新连接、选择相同目录和文件，可尝试核验已传部分后继续。

> [!IMPORTANT]
> 文件夹授权只限制文件面板的访问范围。拥有键鼠控制权的访客仍能以机主的当前权限操作应用。请只与可信的人共享，提前关闭敏感内容。

## 项目指南

| 想做什么 | 从这里开始 |
| :--- | :--- |
| 核对功能 | [功能与限制](docs/features.zh-CN.md) · [配对与隐私](docs/pairing.zh-CN.md) |
| 排查卡顿 | 点左上角的连接状态，打开「连接诊断」。参阅[延迟测试](docs/latency.zh-CN.md)和[实机记录](docs/field-note.zh-CN.md) |
| 复现实验 | [双机对测](docs/comparison.zh-CN.md) · [更新与复测](docs/retest.zh-CN.md) |
| 查看源码 | [远程窗口](ui/client.js) · [信令服务](signaling/server.cjs) · [原生输入](native/index.cjs) |

每台被控电脑同时只允许一名访客。应用运行、桌面解锁且授权有效时，已配对设备可以直接重连。后台在线和登录时启动都需主动启用。不共享音频。另见[可选的剪贴板收发](docs/clipboard.zh-CN.md)。

[版本记录](CHANGELOG.md) · [验收矩阵](docs/acceptance.zh-CN.md) · [设计系统](docs/design.zh-CN.md) · [隐私与安全边界](docs/privacy.zh-CN.md)

## 构建与验证

<details>
<summary><strong>开发环境、测试和打包</strong></summary>

在目标系统上使用 Node.js 22.13 或更高版本。Mac 需要 Xcode 命令行工具，Windows 需要 .NET Framework 4.x 编译器和 Inno Setup 6.3 或更高版本。

```sh
npm ci
npm run build:native
npm test
npm run e2e
npm run test:multi
npm run test:paired-app
npm run package
```

运行 `npm start` 启动开发版。端到端测试使用真实 WebRTC、合成画面和只演练的键鼠助手。检查布局时先运行 `npx playwright install chromium`，再运行 `node test/layout.cjs`。仓库包含 0.1.2 的版本标签时，可用 `node test/compat.cjs` 做跨版本浏览器回归。

[Windows 验证](https://github.com/Slldyd2077/LumaDesk/actions/workflows/desktop.yml) · [安装验证](https://github.com/Slldyd2077/LumaDesk/actions/workflows/install.yml)

</details>

---

<p align="center">
  <a href="CONTRIBUTING.md">参与开发</a> &nbsp;·&nbsp;
  <a href="SECURITY.md">报告安全问题</a> &nbsp;·&nbsp;
  <a href="LICENSE">Apache 2.0</a> &nbsp;·&nbsp;
  <a href="README.md">English</a>
</p>
