# 技术决策与参考实现

[English](engineering.md) · [界面研究](design.zh-CN.md) · [验收矩阵](acceptance.zh-CN.md)

下表固定到审查时的代码修订。只借鉴设计原理，LumaDesk 的实现独立编写，采用 Apache-2.0。许可证栏按仓库元数据标注。文件可能有单独条款，未明确时按文件核对。没有复制这些仓库的代码或素材。

| 源码或协议 | 许可证线索 | 在 LumaDesk 中的选择 |
| --- | --- | --- |
| [rustdesk/rustdesk](https://github.com/rustdesk/rustdesk/blob/115f0e8cb0d0c595b3fe01877c38eae42922ce7b/src/server/video_service.rs#L65) | AGPL-3.0 | 采集停滞时先核对相邻环节，再请求刷新。单看静止时长会误判静态桌面。 |
| [moonlight-stream/moonlight-common-c](https://github.com/moonlight-stream/moonlight-common-c/blob/bf0fe07b3df9b1250c9627bbebe18c30c7b5118b/src/InputStream.c#L282) | GPL-3.0 | 压力下合并绝对位置。松键前先发完拖拽样本，可靠点按之后不再接收旧位置。 |
| [moonlight-stream/moonlight-qt](https://github.com/moonlight-stream/moonlight-qt/blob/33c33144150336f0b9774aebfed18b798744568f/app/streaming/input/input.cpp#L300) | GPL-3.0 | 分开管理鼠标捕获和系统按键归属。F6 和紧急操作保留在本机。 |
| [SunshineStream/Sunshine](https://github.com/SunshineStream/Sunshine/blob/9ddaadcd2dd2b30b16aa48191b992dfd44fe4bb2/src/platform/windows/display_vram.cpp#L115) | GPL-3.0 | 用生成负载测图形纹理路径。实际采集、编码和回退证据充分后才切换默认链路。 |
| [FreeRDP/FreeRDP](https://github.com/FreeRDP/FreeRDP/blob/8d8f139b71c52fbbbe973b67136fae3cde8834b0/channels/cliprdr/client/cliprdr_main.c#L533) | Apache-2.0 | 先协商允许的剪贴板格式，每个方向单独授权。 |
| [TigerVNC/tigervnc](https://github.com/TigerVNC/tigervnc/blob/79a35c58fb0240c87ba7cca8815659526040cb9d/common/rfb/EncodeManager.cxx#L263) | GPL-2.0 | 建连时按能力选择编码，保留其他格式，并核对实际协商结果。 |
| [novnc/noVNC](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/input/keyboard.js#L166) | 逐文件核对 | 失焦时松开修饰键和依赖按键。组词完成的文本与物理按键走不同路径。 |
| [apache/guacamole-client](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole-common-js/src/main/webapp/modules/Client.js#L131) | Apache-2.0 | 批量数据与输入分通道并限制积压，两者仍会竞争同一链路。 |
| [localsend/protocol](https://github.com/localsend/protocol/blob/62bd3406ec80d62f2ed46269cdc06c4dcc391083/README.md#L245) | 逐文件核对 | 传输绑定会话和具体项目。发送完成时仍需取得接收端落盘回执。 |
| [syncthing/syncthing](https://github.com/syncthing/syncthing/blob/f685b987280a4f07578ace610671947b80dd022d/lib/model/folder_sendrecv.go#L1773) | MPL-2.0 | 复用已有字节前重新核对摘要。只有主动发起的传输才能使用断点，不监视用户目录。 |
| [KDE/kdeconnect-kde](https://github.com/KDE/kdeconnect-kde/blob/2465366943416a6144a7590284d299897ccabb7d/plugins/clipboard/clipboardplugin.cpp#L56) | 逐文件核对 | 跳过已知敏感标记。使用摘要与会话代次去重，避免依赖两台电脑时钟同步。 |
| [microsoft/Hybrid-Computer-Use](https://github.com/microsoft/Hybrid-Computer-Use/blob/3dce91a97018837ea4bf5522924e6851ec2cb4a0/docs/PLATFORMS.md#L150) | MIT | 区分操作投递、新画面和已核实的结果。结果未知时先观察，避免盲目重试。 |
| [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg/blob/21a9f0f7055b5036c637394a66c4a1ab72018d7d/libavcodec/videotoolboxenc.c#L1646) | 逐文件核对 | 以原生测试核对实时编码与重排，不随应用分发额外编解码库。 |
| [GStreamer/gstreamer](https://github.com/GStreamer/gstreamer/blob/6a5f9526e268d06fd5615a5df3cfb2bc5c127ce1/subprojects/gstreamer/plugins/elements/gstqueue.c#L1) | 逐文件核对 | 限制队列长度。积压时优先新画面，同时保持必要输入和文件数据的顺序与完整性。 |

## 采集、编码与对照

- [WebRTC 统计规范](https://www.w3.org/TR/webrtc-stats/)定义了编码、网络与解码指标。结合[视频呈现回调](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback)追踪同一屏幕的呈现次数与间隔。识别画面变化需要另加可观测的标记，下一帧不一定包含操作结果。
- [libwebrtc 接收端时序](https://webrtc.googlesource.com/src/+/refs/heads/main/modules/video_coding/timing/timing.cc)包含自适应等待和渲染调度。直连可请求低播放延迟，弱网保留标准缓冲。仅根据 [MediaCapabilities](https://developer.mozilla.org/en-US/docs/Web/API/MediaCapabilities/encodingInfo) 不能证明硬件是否真正参与了这次编码。
- Windows 对照 [DXGI](https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/desktop-dup-api) 和 [Windows Graphics Capture](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/screen-capture)。Mac 测 [ScreenCaptureKit](https://developer.apple.com/videos/play/wwdc2022/10155/) 与 VideoToolbox。不同尺寸、设备或合成采集的结果分开记录。暂不把独立原生样例视为已接入的默认媒体通路。
- [Parsec 诊断](https://support.parsec.app/hc/en-us/articles/32381603663636-Stream-Overlay-Stats-and-Logging)、[AnyDesk 显示选项](https://support.anydesk.com/docs/display)、[TeamViewer 工具栏](https://www.teamviewer.com/en-us/global/support/knowledge-base/teamviewer-remote/remote-control/remote-session-toolbar/)提供了功能组织参考。UU 的信息来自[现场记录](field-note.zh-CN.md)，各产品的延迟定义和测试负载尚未统一。

## 文件、权限与智能体

- [Cyberduck 任务](https://docs.cyberduck.io/cyberduck/transfer/)和 [Syncthing 文件同步](https://docs.syncthing.net/users/syncing.html)启发了冲突与临时文件的分离。目录必须由本地选择，拖入路径通过 [Electron webUtils](https://www.electronjs.org/docs/latest/api/web-utils) 在隔离预加载层解析，数据通道仅用不透明编号。
- [Windows UI Automation](https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-securityoverview) 与 [Apple AXUIElement](https://developer.apple.com/documentation/applicationservices/axuielement) 都涉及额外内容访问。未确认的焦点只能报告未知，系统事件回执不能作为文本已写入的证据。
- [MCP 本地传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)、[Anthropic Computer Use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool)、[OpenAI Computer Use](https://developers.openai.com/api/docs/guides/tools-computer-use/) 与 [Playwright 操作检查](https://playwright.dev/docs/actionability)用来设计操作前提和结果检查。结构化工具不能自行批准权限。
- 现有的 WebRTC 功能由固定版本 Electron 提供。新增媒体依赖之前需要分别检查 [FFmpeg 构建选项](https://www.ffmpeg.org/legal.html)、[GStreamer 组件](https://gstreamer.freedesktop.org/documentation/coreelements/queue.html)、各平台条款及专利授权。Apache-2.0 项目许可本身不能证明这些模块可以随包分发。
