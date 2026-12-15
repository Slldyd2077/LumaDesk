# Release history · 更新记录

## 0.8.0 · Interactive work · 交互与协作

- Optional local MCP access is limited to one approved device and connection. Both the Windows launcher and the Mac desktop require local consent. A pending display change checks authorization again after releasing the old screen.
- 可选本机 MCP 限于一台获准设备和一次连接，Windows 启动器和 Mac 桌面均须本机确认。切屏在释放旧屏后再次核验授权。
- With separate app permission, locate a window on an approved screen, check focus and compare a whole field locally in supported editors. A keyboard event alone never confirms the result.
- 经单独授权，可定位获准屏幕上的应用窗口、检查焦点，并在支持的编辑器中本机比对整段文字。按键投递与结果核验分别报告。

- On capable Apple silicon hosts, improve high-resolution desktop response and limit early queue pressure before changing resolution. Preserve manual codec, resolution and efficiency preferences.
- 在符合条件的 Apple 芯片被控端优化高分辨率交互，启动时先缓解短时排队再判断是否降分辨率。保留手动编码、分辨率和节能偏好。
- Show idle warnings in the session and file workspace. A deliberate confirmation can refresh the idle timer. The four-hour limit remains in effect.
- 在会话和文件工作区提示空闲截止时间。主动确认后可重置空闲计时，四小时会话上限保持不变。

- Check the exact target, fresh frames and each file receipt through a versioned agent interface. F6 stops tool input. Observation and human takeover remain visible in the toolbar.
- 智能体可用版本化接口核对输入目标、最新画面和每项文件回执。按 F6 停止工具输入，工具栏显示仅观察和本机接管状态。

- Local review can check a release, its digest and signing status. Installation and rollback require separate owner confirmation and verified recovery records.
- 支持在本机核对发布来源、摘要和签名状态。安装与回滚分别要求机主确认并验证恢复记录。

## 0.7.1 · Long transfers and local pause · 长时间传输与本机暂停

- Keep the viewer paused after F6, including when a legacy agent requests another display or refocuses a parked session.
- 按 F6 暂停后，旧版智能体切屏或再次请求聚焦后台设备都不能恢复输入。

- Actual reads and writes in an approved file stream now refresh the host’s inactivity timer. A paused job, a stalled request, folder browsing and heartbeats leave it unchanged. Four hours remains the maximum session length.
- 在授权目录内实际读写新的文件块时，会刷新被控端的空闲计时。暂停、卡住、浏览目录或发送心跳都不会延长会话。单次会话上限仍为四小时。
- Preview publishing now requires separate Windows x64 and Apple silicon receipts for full-length transfers, matching hashes and idle expiry after cancellation.
- 发布预览版前，分别检查 Windows x64 和 Apple 芯片 Mac 上的真实时长传输、文件摘要和取消后的空闲断开记录。

## 0.7.0 · Office workspace · 远程办公

- Choose clipboard directions independently. Copy once, or opt in to sharing new text and images on the active display.
- 双方分别选择剪贴板方向。按需收发一次，也可明确选择同步当前屏幕上的新内容。

- Select multiple files and folders, review name conflicts and restart interrupted transfers after validating the original device, file and destination. Each file has a separate disk receipt.
- 多选文件和目录，逐项处理同名冲突。传输中断后，重新验证设备、源文件和目的目录，再从已校验的断点继续。各文件独立显示落盘回执。

## 0.6.0 · Interactive feedback · 操作反馈

- Separate input dispatch, peer receipt, native handling and frame presentation in diagnostics. A delivered event does not establish an application result.
- 区分本地发送、对端接收、原生助手处理和画面呈现。系统投递回执不能证明应用操作完成。

- Save display-specific zoom, frame and bitrate limits, resolution policy, and preferred codecs. Compare the source and active picture sizes. F6 enables local panning.
- 按屏幕保存缩放、帧率、码率、分辨率和编码偏好。显示源画面与实际尺寸，按 F6 可在本机平移。

## 0.5.0 · Paired devices · 我的设备

- Save approved computers in an encrypted, per-user device library. Pairing requires independent confirmation on both computers. It never starts a session.
- See verified availability, reconnect with one click, switch displays and manage access. Local network discovery is the default. Public signaling is optional.
- Give independent agents, keyboard and mouse input, file search and transfer separate permissions. Disconnect, pause and unpair are distinct actions.
- 双方机主分别核对并确认后，设备保存在当前系统用户的加密设备库。完成配对不自动共享屏幕。
- 可以查看在线状态、一键连接、切换屏幕和管理权限。默认使用局域网，可选公共配对服务。
- 键鼠、独立智能体、文件查找和收发分别授权。普通断开保留关系，暂停阻止重连，解除配对撤销授权。

## 0.4.0 · Desktop interface review · 桌面界面审查

- Shared visual system for invitations, consent, the remote toolbar, file transfer and diagnostics. Stable controls for people and computer-use agents.
- 邀请、授权、远程工具栏、文件收发和连接诊断使用统一的视觉系统。保留智能体可识别的名称和稳定的操作位置。
