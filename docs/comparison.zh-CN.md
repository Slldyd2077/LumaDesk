# 远程桌面实机对测

[English](comparison.md) · [离线测试页](probe.html) · [空白记录表](trial.csv) · [统计脚本](../scripts/benchmark.cjs)

**当前状态 · 已记录[首轮真机观察](field-note.zh-CN.md)，同条件对测仍待完成。** 这套方法比较 LumaDesk、网易 UU 远程和直接操作本机的表现，分别测量按下鼠标到看见远端响应的时间，以及人和智能体能否正确完成任务。

## 双机快速检查

1. 双方同意后，使用不含敏感资料的测试账户和桌面。安装待测 Windows 软件包，记录 SHA-256，重启应用后核对实际版本。Mac 也按相同方式检查。记录安装程序和系统警告。任一方无法独立结束会话时停止测试。
2. 在被控电脑本地打开下载好的 [probe.html](probe.html)，浏览器缩放设为 100%，批准连接后将测试页切到前台。测试页不会发起网络请求。不同产品使用相同的显示器、浏览器、鼠标和缩放设置。
3. 在主控电脑上依次单击 A、E、I 各一次。确认计数栏显示 `3  AEI`，将「读数」旁的六个字符输入「答案」，再到被控端核对。输入框以外的误点会记为 ×。在被控端刷新网页即可清零并更换随机读数。
4. 调整主控窗口大小和进入全屏后分别重试，再交换主控与被控端重复测试。用 UU 完成同样操作。覆盖 Windows 的 100%、125%、150% 缩放和 Mac Retina 显示器。检查顶部中间的 B 是否被任一端工具栏拦截。[不同系统对窗口录屏排除的处理不同](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows)，需从被控端核实落点。

### 用 Skydive 验证

根据 [OpenAI 发布说明](https://openai.com/index/meet-skydive/)和 [Mac 使用指南](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac)，Skydive 能在 Mac 上观察并操作屏幕可见内容。截至 2026 年 12 月 15 日，公告将 Windows 版列为后续计划，以上资料未公布直接接入接口。请用 Mac 主控 Windows，在远程窗口完整可见的情况下把 Skydive 面板移到一旁。记录 ChatGPT 版本、模型速度和操作速度。两款远程软件都用同一条文字指令。

> 只在远程测试网页里操作。依次单击 A、E、I 各一次，读出「读数」旁的六个字符，输入「答案」框。到此停止，不要提交。

限时 60 秒。被控端须恰好记录三次正确点击，答案完全一致，全程无需人工纠正且没有操作远程窗口以外的内容。人在现场观察，分别验证 Skydive 的「停止」和被控端自身的断开按钮。账户未开通时标记为未测。模拟点击不能证明 Skydive 兼容。

## 配对试验

按轮次编号记录两端系统版本、显卡、CPU、分辨率、刷新率、缩放、键盘布局、实际客户端版本、会员档位和电源模式。能查到时附上编解码器和硬件加速状态。另存配置、起止时间、相机帧率、网络往返时间、丢包率及可用带宽。发布前去除邀请信息、地址、桌面内容和账号标识。

- 同一对机器双向测试。先接有线局域网，再分别使用两个互联网接入点。各自记录实际直连、中转或未知路径。连不上的尝试计入连接失败。
- 先尽量对齐分辨率、帧率上限和画质，再单独测试各自可用的最高画质。记录无法对齐的设置。用同一鼠标和显示设置直接操作每台被控电脑，得出本机基准。
- 预先写定配置和顺序。A 为 LumaDesk，B 为 UU，按 A–B–B–A 重复两轮，每次重新连接。每次连接后预热 30 秒，再进行 30 次点击测量及每项适用任务各 5 次。样本不足时标注为探索性结果。所有失败尝试都要保留。

| 任务 | 单次通过条件 |
| --- | --- |
| `join` | 最后一次批准后 30 秒内看见可用画面并正确点击 E。配对准备时间另记，批准前连接失败也计入失败。 |
| `click` | 光标预先停在 E 中心，按下一次后 2,000 毫秒内计数栏变色，恰好新增一个 E。每次间隔至少三秒。 |
| `grid` | 重置后依次单击 A 到 I，结果须为 `9  ABCDEFGHI`，且未误触本机控件。 |
| `edit` | 在空白纯文本文档输入 `A中文🙂Z`，拖选中间三个字符，替换为 `x` 后撤销。在被控端核对 `AxZ` 和还原后的原文。输入法和显式发送文字分开记录。 |
| `agent` | 完成上面的 Skydive 任务。另记耗时和人工纠正次数。 |
| `stop` | 在临时文档里按住 Shift 或拖动，再切换焦点，确认按键与鼠标均已释放。被控端结束会话后，主控输入不得再生效。模拟断网重试，记录恢复耗时。 |

单独测试拒绝连接。授权前主控方不得看到受保护内容或获得操作权。按键卡住、误操作或无法停止均应阻止发布，即使延迟表现很好。Windows 的 [SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput) 受进程完整性级别约束，使用普通应用验证，安全桌面提示交由本地用户处理。Mac 分别核对[屏幕录制](https://support.apple.com/guide/mac-help/control-access-screen-system-audio-recording-mchld6aa7d23/mac)和[辅助功能](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac)权限。

## 测量与统计

用每秒至少 240 帧的摄像机同时拍到与鼠标开关同步的指示灯和主控画面中的计数栏。以指示灯首次亮起为起点，以正确命中后计数栏背景首次变色为终点。按 `click_ms = 1000 × (变色帧号 − 按下帧号) / 实际拍摄帧率` 计算。240 帧每秒时，每帧跨度为 4.17 毫秒。保留原始帧号和实际采集帧率。本地光标反馈和网络延迟读数都无法测出这个区间。没有同步指示灯时只做功能测试。

复制一份 [trial.csv](trial.csv) 到私有目录。保留原始表头，使用 UTF-8，每次尝试占一行，字段内不用引号或逗号。标识以英文字母或数字开头，可包含英文字母、数字、点、加号、连字符或下划线，最多 80 个字符。

| 列 | 填写方法 |
| --- | --- |
| `run`、`trial` | 不同会话、条件和任务分别使用唯一轮次编号。该轮内从 1 连续编号。 |
| `product`、`viewer_version`、`host_version` | 产品填 `LumaDesk`、`UU` 或 `local`。记录两端实际版本。本机测试页的两列均填浏览器版本。 |
| `viewer_os`、`host_os` | 按主控、被控顺序填写 `windows` 或 `macos`。 |
| `network`、`route`、`profile` | 固定网络编号、`direct` / `relay` / `unknown`、配置编号。本机测试时网络和路径都填 `local`。不同机器、缩放、档位或输入方法分配不同配置编号。 |
| `operator`、`task`、`result` | 操作者填 `human` 或 `skydive`，任务使用上表英文名，结果填 `pass` 或 `fail`。 |
| `click_ms` | 仅 `click` 成功时填大于零且不超过 2000 的十进制毫秒数。其他情况留空，保留行末逗号。 |

在仓库根目录用 Node.js 运行，文件路径改为实际位置。

```sh
node scripts/benchmark.cjs /path/to/private-trials.csv
```

脚本以 JSON 输出，按 `product` 到 `task` 的所有列分组。成功率分母包含失败。每组成功的点击耗时按数值升序排列，取第 `ceil(p × n / 100)` 个值作为第 p 百分位，从 1 开始计数。百分位为 null 表示没有有效计时。对照原计划核实轮数和试验次数，防止遗漏末尾的记录或整轮数据。

一起报告 P50、P95、成功数、失败数和本机基准。滚动时检查掉帧、定格和小字辨识度。只有在配对条件一致、各轮 P95 改善幅度持续超过测量误差、任务成功率和可读性均不下降时，才报告该方向和条件下的延迟优势。路径不匹配的结果可说明实际体验，但无法单独判断传输性能。

## 设计依据

- [LumaDesk 的 WebRTC 客户端](../ui/client.js)请求最高每秒 60 帧的采集，Mac 清晰模式在 2560 × 1600 以内优先流畅的 VP8。清晰模式上限为每秒 30 帧、12 Mbps，连续滚动或拖动时可临时提高到每秒 48 帧、16 Mbps，流畅模式上限为每秒 60 帧、18 Mbps。可按网络反馈和用户设置调整。结果受协商和编码器支持情况影响。记录运动时的实际编解码器、分辨率和帧率。界面显示的 RTT 是网络往返时间。
- [网易 UU 官网](https://uuyc.163.com/)标称最高 4K、144 帧，[真彩说明](https://uuyc.163.com/help/20241216/40221_1200122.html)给出了 4:4:4 的显卡和系统限制。对测前核对[会员档位](https://uuyc.163.com/blog/20261130-wqsdw.html)、[Mac 权限](https://uuyc.163.com/help/macos.html)和[网络路径](https://uuyc.163.com/help/global-latency.html)。这些上限不能说明实测点击延迟，也无法据此推断私有传输协议。
- [Moonlight 输入代码](https://github.com/moonlight-stream/moonlight-common-c/blob/bf0fe07b3df9b1250c9627bbebe18c30c7b5118b/src/InputStream.c#L713-L807)合并尚未发送的移动事件，遇到鼠标按键时结束这一批。[视频调度代码](https://github.com/moonlight-stream/moonlight-qt/blob/127e1d24eafaa192054fe326f1a5211cb0e5c19d/app/streaming/video/ffmpeg-renderers/pacer/pacer.cpp#L236-L277)在队列积压时丢弃旧帧。因此测试同时关注拖动终点和高负载下的可见响应。
- [noVNC 键盘处理](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/input/keyboard.js#L256-L291)在失焦时释放按键。[工具栏代码](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/app/ui.js#L1817-L1861)在使用虚拟按键后归还画面焦点，并在仅观看时隐藏输入操作。主控界面变更后要复查这些状态切换。
