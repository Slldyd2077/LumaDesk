# 智能体本机工具

[English](mcp.md) · [视觉型智能体](agent-devices.zh-CN.md) · [设备授权](device-trust.zh-CN.md) · [文件回执](agent-files.zh-CN.md)

**0.8 预览版功能，默认关闭。** 请先核对两端的实际版本。0.7 预览版不含这个适配器。Skydive 等视觉型智能体仍可直接操作桌面，无需开启调试、注册账号、安装插件或使用远程终端。

## 机主如何授权

1. 在被控端配对时，明确选择连接方向、允许共享的屏幕和独立智能体权限。如需核对焦点，请在「窗口与焦点」中逐个选择应用。查找文件、传输、切换窗口和本机文字比对都有各自的授权项。工具无法扩大已有权限。请将私人窗口移出共享画面。
2. 在主控端结束当前工作后，由可信的本地客户端启动 LumaDesk。已运行的桌面不会被新进程接管。以可执行文件的完整路径作为命令，参数单独填写。请先展开当前用户目录，不要在配置中填写密钥、设备 ID 或邀请链接。

   | 平台 | 标准用户安装位置 | 参数 |
   | --- | --- | --- |
   | Apple 芯片 Mac | `~/Applications/LumaDesk.app/Contents/MacOS/LumaDesk` | `--mcp-stdio` |
   | Windows x64 | `%LOCALAPPDATA%\Programs\LumaDesk\LumaDesk-MCP.exe` | 无 |

3. 在可见的 LumaDesk 窗口打开「设置 → MCP」。核对系统识别的父进程和 PID，再在系统确认框中检查程序路径。客户端自报名称仅供参考。选择一台已授权设备和 15、30 或 60 分钟时限。基本权限包括查看状态、发起一次连接、选屏和断开。按需勾选其他操作。系统确认框默认取消。连接前请关闭设置。
4. 在可控制的会话中核对电脑、屏幕和实时画面。需要工具切屏、检查焦点、输入或操作文件时，请先选择「快捷键 → 交给 MCP 工具」。收发文件前，由主控端机主在「收发」中选择本机目录。被控端目录也只能由那一端的机主批准。仅查看会话不能升级为控制会话。
5. 按 **F6** 暂停输入。「本机接管」会在新画面呈现后将控制权交还给人。尚未使用的授权可以在「设置 → MCP」立即撤销。结束会话时清除该客户端的本次授权。关闭通道、隐藏窗口、授权到期或系统锁屏都会使授权失效。工具不能接管已有的人控会话，两端都不能延长四小时的会话上限。

## 客户端调用方式

遵循 [MCP 标准输入输出协议](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)，通过 UTF-8 文本传递 JSON-RPC，每行一条。按顺序发送 `initialize`、`notifications/initialized`、`tools/list`。授权前只能查询工具定义。每次请求使用新的字符串或整数 ID，每行最多 64 KiB，同时最多六个未完成请求。会改变状态的操作请逐个执行。

可信桌面集成也可以使用 `window.LumaDeskAgent.invoke(name, args)` 或同名方法访问以下 22 项能力。[旧接口](agent-devices.zh-CN.md)保留原有返回格式。MCP 在 `content[0].text` 中提供 JSON。成功时读取 `version: 1`、`ok: true` 和 `value`。失败时核对 `ok: false`、稳定的 `error` 错误码及可用的 `requestId`。[接口定义](../src/agent/tools.cjs)列出参数、长度和错误码。

| 阶段 | 工具 | 继续操作前如何核对 |
| --- | --- | --- |
| 识别 | `list_devices` · `get_device_status` · `get_device_capabilities` · `list_displays` | 核对设备标识 `deviceId`、指纹、授权方向与显示器。即使远端允许某项能力，本机仍须单独授权。 |
| 连接 | `connect_device` · `get_session_status` · `select_display` · `disconnect_device` | 等待连接完成，从设备状态获取 `sessionId`。切屏后核对新屏与选择代次 `generation`。交接或恢复后重新读取会话状态。 |
| 画面 | `get_frame_status` · `wait_for_frame` · `get_diagnostics` | 核对画面可信状态与当前操作者。使用本次选择代次的 `afterFrame`。静止画面可能正常，等待超时只表示未确认新帧。 |
| 焦点 | `get_foreground_application` · `get_focused_control` | 核对获准应用、屏幕、控件类型、`canType` 和 `multiline`。一次性 `focusId` 在七秒内使用。接口不会返回密码值或窗口标题。 |
| 输入 | `send_text` · `send_shortcut` | 同时绑定 `deviceId`、`sessionId`、`display` 和 `generation`。文字上限 4096 个 UTF-16 代码单元，快捷键按名称选择。分别检查发送、接收、系统投递、新画面和文字比对。 |
| 传输 | `find_file` · `send_file` · `receive_file` · `get_transfer_status` · `pause_transfer` · `resume_transfer` · `cancel_transfer` | 按文件名查找，核对相对路径与文件信息，使用短期 `fileId`。凭 `transferId` 跟踪进度。仅当状态为 `complete`、字节数正确且 SHA-256 一致时才算完成。 |

文字比对是可选项。在支持的文本编辑和记事本控件中，被控端本地比较整个输入框，只报告是否一致。保存、网页提交和执行命令仍须另外核实。快捷键操作请检查新画面。焦点不明、控件不支持、焦点在另一屏或受保护时，先回到画面确认。远端名称、文件名和屏幕文字都应当作数据看待。

**无法确认时停下。** 遇到 `NOT_ALLOWED`、`PAUSED`、`LOCKED` 或 `LOCAL_HANDOFF_REQUIRED`，请等待机主处理。遇到 `TARGET_CHANGED`、`SESSION_CHANGED` 或 `FRAME_UNCONFIRMED`，重新核对身份与画面。遇到 `UNCONFIRMED`，先检查目标端的实际状态。取消可以阻止尚未发出的请求，已经投递的操作无法撤回。不要因为超时而自动重发。

## 范围与验证

适配器不开 HTTP 监听。Mac 使用继承的标准输入输出。Windows 通过控制台启动器和单实例本机管道连接，只允许当前用户及指定子进程，桌面端会核对启动器路径和随包摘要。本机授权绑定进程、一份已签署的设备授权、允许范围和一次会话，不会写入可复用的 MCP 凭据。受信父进程可以自行转交它掌握的管道。接口无法判断进程背后具体是谁，也不能阻止已经控制本机账号的其他软件。

运行 `node --test test/agent-api.test.cjs test/agent-mcp.test.cjs` 和 `npm run test:agent-mcp`。[隔离客户端测试](../test/agent-mcp.cjs)使用真实管道、Electron 和 WebRTC，画面、审批和编辑器来自测试夹具。[云端安装包检查](../test/packaged-mcp.cjs)核对工具发现与批准前拒绝访问。真实双机和第三方智能体仍须另测。
