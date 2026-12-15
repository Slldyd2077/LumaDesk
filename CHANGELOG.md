# Release history · 更新记录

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
