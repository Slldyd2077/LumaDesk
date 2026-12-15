# LumaDesk 桌面设计系统

[English](design.md) · [功能核对](features.zh-CN.md) · [智能体文件收发](agent-files.zh-CN.md)

## 设计目标

让操作者一眼看清正在连接谁、能做什么、操作是否生效、如何停止。窗口中只有一个可输入的远端目标。权限、失败与等待的表达优先于视觉装饰。真实界面和模拟器共享视觉基础，授权路径各自独立。

## 桌面产品研究

依据公开产品截图、功能手册和设计文章，检查了浅色与深色窗口、焦点、路径、命令入口和进度反馈。比例为对截图的近似观察，随产品版本、缩放和窗口而变。未将参考产品的图标、界面或图片打包进 LumaDesk。

| 参考产品 | 在界面中观察到的处理 | 对本次设计的影响 |
| --- | --- | --- |
| [Panic Transmit](https://help.panic.com/transmit/transmit5/getting-started/) · [传输](https://help.panic.com/transmit/transmit5/transfers/) | 双栏接近等宽。短路径和表头各占一行，活动列表从工具栏单独展开。 | 两端目录保留在同一行。队列固定在下方，原位置能继续点文件。 |
| [ForkLift](https://www.binarynights.com/manual) | 示例中的两个工作栏合计约占窗口六成。活动栏由短蓝线识别，路径、状态与列表对齐。 | 收发优先让出空间给两个等宽文件栏，用选中指示和设备名称辨别方向。 |
| [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) | 导航、列表和正文沿共同基线排列。弱化的背景和细线分隔多个信息层级。 | 固定工具栏区域，分开呈现目标、连接读数与输入工具。 |
| [Raycast](https://manual.raycast.com/action-panel) · [文件查找](https://manual.raycast.com/file-search) | 上方检索，中间对齐结果，操作与按键提示相邻。Escape 返回上一级。 | 键盘入口跟随操作显示。Esc 关闭本地菜单时不落到远端。 |
| [Finder](https://support.apple.com/guide/mac-help/organize-your-files-in-the-finder-mchle9f0a1b2/mac) | 左侧位置栏约占示例窗口六分之一，顶部有路径上下文。图标、列表列和聚焦提示承担不同职责。 | 文件名和相对目录分层。文件类型配图标，数字右对齐，目录始终可核对。 |
| [Craft](https://www.craft.do/it/blog/craft-update-3-3-7) | 稳定的窄导航区、宽工作区，标题和视图操作共享横轴。 | 首页把共享这台电脑与连接另一台电脑分开，申请授权时把核对内容保留在选择区旁。 |
| [Arc](https://start.arc.net/master-multitasking) · [历史界面](https://www.tomsguide.com/opinion/i-almost-ditched-chrome-for-the-arc-web-browser-heres-why) | 切换、分屏和临时查看都保留当前上下文，切回时目标有明确的位置。 | 按固定顺序显示设备与屏幕。缩略图与当前屏标记使用相同尺寸。 |
| [LocalSend](https://localsend.org/) · [开源实现](https://github.com/localsend/localsend) | 列表逐项显示文件、大小与进度，接收目录在列表附近，底部有整体任务反馈。 | 传输按接收字节推进。完成、暂停、失败、取消分别计数，成功须有落盘回执和摘要。 |

## 可复用基础

- [tokens.css](../ui/tokens.css) 统一角色色、系统字体、字号、行高、圆角、间距、动效时间和阴影。基础间距 4 px。常用步进 4、8、12、16、20、24、32 px。描边和图标光学校正可使用更小单位。
- macOS 用系统 UI 字体与苹方。Windows 优先 Segoe UI Variable Text 和微软雅黑 UI。标题 20–24 px，分区 14–16 px，正文和文件名 13–14 px，注释 12–13 px。数据使用等宽数字。
- [components.js](../ui/components.js) 创建原创 24 单位 SVG 路径，按 16、18、20、24 px 输出，描边 1.65。由按钮提供名称和工具提示。图标不重复朗读，用户输入只写入文本节点。
- [controls.css](../ui/controls.css) 管理按钮、文本框、复选、快捷键、聚焦和状态。小控件圆角 6 px，按钮 8 px，输入组合 10 px，面板 12 px，主要弹窗 18 px。常用热区 32、36、40 px，保留小窗与密集行的键盘路径。
- [style.css](../ui/style.css) 只组织导入。连接、远程桌面、弹窗、文件、诊断分别归属单一模块。不要在文件尾为相同断点重复叠加覆盖。新增功能先整理现有层级。
- 基础色使用中性蓝灰，深蓝确认动作、冰蓝选中，成功、等待和风险分别用绿、琥珀和红。文字和图形共同表达，颜色不能独自承担关键信息。
- 轻量悬停约 120 毫秒。原生弹窗关闭时立即移除交互层。避免对视频、队列位置和热点做动画，不在持续指针事件上读写全局样式。系统选择减少动态效果时禁用动画。

## 功能复核

1. **构图与节奏**　现有入口能否容纳新操作？主操作、当前设备、权限范围和退出是否可见？检查最密集的实际内容、英文长词、中文换行与长文件名。
2. **交互**　覆盖默认、悬停、按下、选中、焦点、禁用、等待、空、失败、部分完成、成功和权限不足。检验 Tab、Shift+Tab、Escape 和关闭后的焦点、草稿、滚动位置。连续记录展开、关闭、切换与异步更新。
3. **智能体**　按可访问名称与键盘执行真实任务。保留元素 ID、数据属性和快捷键。核对重复名称、双击穿透、目标坐标和成功依据。控制权切换必须经过释放旧输入和确认新目标的原有保护。
4. **性能**　记录渲染主线程时间、布局、样式计算、帧间隔和内存。用相同输入序列交替测基线与候选。把渲染器开销、视频编码、网络与人的主观感受分别记录。
5. **复测**　完成重大功能后回到整页，检查是否减少了确认成本与误触，是否挤占其他任务。记录系统、主题、语言、缩放、窗口尺寸、失败和未验证项。证据使用合成资料。不要上传真实邀请、桌面内容或录屏。

## 复现验收

在独立检出目录运行 `npm ci`、`npm run build:native` 和 `npx --no-install playwright install --only-shell chromium`。准备对照时，按[界面工作流](../.github/workflows/desktop.yml)从 `78c5326` 导出 0.3.3 到 `dist/ui-before`，再运行 `npm test`。这样也会逐个核对历史界面定位属性。

| 命令 | 验证内容 |
| --- | --- |
| `npm run test:ui` 和 `npm run test:layout` | 中英文、明暗主题、不同缩放与窄窗、键盘焦点、审批与诊断。工具栏在换行断点两侧都要检查控制和仅查看状态。 |
| `npm run test:native-scale` | 在临时配置下验证 Electron、屏幕编号和本机急停浮条。先运行 `npm run package` 后再附加 `-- --packaged` 可验证打包结果，过程中不安装。 |
| `npm run test:agent-files` 和 `npm run test:file-walkthrough` | 用两端的真实 WebRTC 通道和隔离目录校验收发、暂停、重名、回执和列表位置。 |
| `npm run test:ui-performance` | 设置 `LUMA_BEFORE=dist/ui-before` 后，交替测量两套界面的主线程、布局、回收后堆内存和刷新成本。 |
| `npm run test:ui-video` | 按旧、新、新、旧的顺序播放同机合成的 1080p 滚动桌面。同步查看呈现帧率、实际分辨率和标记反馈。 |

本地录制可指定 `LUMA_DESIGN_OUTPUT`、`LUMA_WALKTHROUGH=1`，或在文件联测时指定 `LUMA_FILES_OUTPUT`。文件联测会生成短期邀请，分享录像前裁去建连部分。云端只保留数值结果和运行器内合成的指定静帧。录制帧率、应用呈现帧率和网络 RTT 各有独立含义。真实设备验收另行记录。
