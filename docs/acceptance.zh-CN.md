# LumaDesk 功能验收矩阵

[English](acceptance.md) · [同条件复测](comparison.zh-CN.md) · [现场记录](field-note.zh-CN.md) · [原始清单](acceptance.json)

每行的结论只适用于列明的场景。云端和本机的隔离桌面程序都不等同于物理双机，演练输入不能证明目标应用已执行任务。

九个标记依次对应 **设计、实现、编译、自动测试、模拟、桌面客户端、物理双机、真实智能体、发布**。实心表示已有相应证据，空心表示待验证。各项独立记录。箭头指向已发布该基础能力的预览版，后续改进仍须单独验证。

| 优先级与功能 | 验证阶段 | 现状、问题与结果 | 方案与依赖 | 权限 · 开销 · 智能体 | 自动化入口 | 真机待验与边界 |
| --- | --- | --- | --- | --- | --- | --- |
| P0 · **设备与长期配对** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 双向独立确认，重开保留 | 系统凭据与加密 SQLite | 机主确认 · 空库零连接 · 独立智能体密钥 | [device-directory.test](../test/device-directory.test.cjs) · [device-desktop](../test/device-desktop.cjs) | 重启系统、签名变化、整机恢复 |
| P0 · **在线状态** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 认证探测与网络故障分开 | 共享组播或 WSS，短租约 | 配对后可见 · 不采集 · 状态可读 | [device-network](../test/device-network.cjs) · [device-scale](../test/device-scale.cjs) | 跨 Wi-Fi 与网线、实际休眠 |
| P0 · **暂停与撤销** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 离线撤销，延迟恢复受阻 | 撤销和通知同事务，凭据另行清理 | 本端停控 · 失败重试 · 智能体不可恢复 | [device-directory.test](../test/device-directory.test.cjs) · [device-actions](../test/device-actions.cjs) | 双端备份同时回退 |
| P0 · **临时协助** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 六位核对，一次重连仍需批准 | 独立邀请和短期回访 | 逐次批准 · 无空闲流量 · 禁止代批 | [session](../test/session.cjs) · [reconnect-flow](../test/reconnect-flow.cjs) | 新旧实机间协助 |
| P0 · **桌面采集** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 桌面端已接入，基准源为合成内容 | Electron 逐屏取源，保持回退 | 机主选屏 · 无麦克风 · 标明采集状态 | [session](../test/session.cjs) · [latency](../test/latency.cjs) | DXGI、WGC、ScreenCaptureKit、真实 GPU 数据 |
| P0 · **编码选择** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 协商与自适应已接入 | 实际协商结果与分辨率分别记录 | 不增权 · 测量最慢帧 · 智能体重清晰 | [latency](../test/latency.cjs) · [encoding-probes](../test/encoding-probes.cjs) | 五种编码与真实硬件路径 |
| P0 · **画面反馈** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 区分 RTT、呈现及标记反馈 | 发端和收端统计、单调时钟 | 脱敏 · 采样开销 · 回执不等于结果 | [stats.test](../test/stats.test.cjs) · [diagnostics.test](../test/diagnostics.test.cjs) · [latency](../test/latency.cjs) · [field-flow](../test/field-flow.cjs) · [file-latency](../test/file-latency.cjs) | 真实应用处理与物理显示 |
| P0 · **键鼠顺序** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 拖动、和弦、失焦已验 | 移动合并与可靠边界 | 控制权 · 有界积压 · 首帧前停控 | [controls.test](../test/controls.test.cjs) · [interaction](../test/interaction.cjs) · [multi](../test/multi.cjs) | 目标系统物理落点与混合 DPI |
| P0 · **精确输入** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 原样输入、显式文字、路径和换行 | 焦点检查与 Unicode 投递 | 键鼠许可 · 有限长度 · 区分投递与核实 | [field-flow](../test/field-flow.cjs) · [interaction](../test/interaction.cjs) · [windows-browser](../test/windows-browser.cjs) | 真实输入法、密码框、剪贴板 |
| P0 · **多机多屏** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 前台唯一，最多四机四屏 | 独立来源和代次隔离 | 逐屏授权 · 后台目标 2 fps · F6 | [multi](../test/multi.cjs) · [device-actions](../test/device-actions.cjs) | 热拔插与真实焦点 |
| P0 · **显示缩放** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 适应、原始像素、缩放与平移已联调 | 共用几何换算，保存本地屏幕偏好 | 不增权 · 无像素读回 · 坐标重算 | [display-profile.test](../test/display-profile.test.cjs) · [viewport](../test/viewport.cjs) | 1:1、边缘、拖动、尺寸改变 |
| P0 · **断线恢复** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 同一连接短时中断后重新核对，手动继续 | 冻结输入、重新认证与首帧门禁 | 不重放 · 有限重试 · 显式继续 | [recovery.test](../test/recovery.test.cjs) · [recovery](../test/recovery.cjs) | 抖动、切换接入点、信令重启 |
| P0 · **双向剪贴板** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 隔离客户端内存剪贴板，文字与图片往返通过 | 主机逐次同意读出，可另行允许同步 | 默认关 · 分块与去重 · 独立智能体禁用 | [clipboard.test](../test/clipboard.test.cjs) · [clipboard-consent.test](../test/clipboard-consent.test.cjs) · [clipboard-flow](../test/clipboard-flow.cjs) · [clipboard-once](../test/clipboard-once.cjs) | 系统格式、历史记录和真实跨平台应用 |
| P0 · **单文件双向队列** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 按接收字节与摘要回执 | 隔离目录与独立数据通道 | 目录授权 · 让路输入 · 逐项回执 | [transfers.test](../test/transfers.test.cjs) · [transfer-flow](../test/transfer-flow.cjs) · [agent-files](../test/agent-files.cjs) | 慢盘、大文件、真实跨网 |
| P0 · **批量与文件夹** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 多选、跨栏拖放、嵌套和空目录已验证 | 清单、限量枚举、目录逐层核验 | 不扩大目录 · 分批调度 · 汇总结果 | [file-desktop](../test/file-desktop.cjs) · [file-workspace.test](../test/file-workspace.test.cjs) | 从系统拖入、长路径与文件系统差异 |
| P0 · **断点与冲突** | `●●● ●●● ○○●` [↗](https://github.com/Slldyd2077/LumaDesk/releases/tag/v0.7.0-preview.1) | 重选同一文件后续传，两端核验已传前缀和最终摘要 | 身份、偏移、摘要与目的地复核 | 替换须批准 · 限制暂存 · 明确原因 | [file-workspace.test](../test/file-workspace.test.cjs) · [file-desktop](../test/file-desktop.cjs) · [file-throughput](../test/file-throughput.cjs) | 物理断网、换盘、本机替换确认框 |
| P0 · **传输与空闲保护** | `●●● ●●● ○○○` | 本机实时时钟双向各 32 分钟，发布回执独立核验 | 仅真实读写或有效输入刷新空闲计时，保留四小时上限 | 不增权 · 常量计时 · 不模拟键鼠 | [session-activity.test](../test/session-activity.test.cjs) · [continuous-transfer](../test/continuous-transfer.cjs) · [session-time](../test/session-time.cjs) | 真实慢盘、长任务与跨网重连 |
| P0 · **权限诊断** | `●●● ●●● ○○○` | 本机设置、状态与按需检测，隔离客户端未申请权限 | 按需申请，未知保持未知 | 不扩权 · 按需 · 恢复建议 | [maintenance-ui](../test/maintenance-ui.cjs) · [layout](../test/layout.cjs) · [native.test](../test/native.test.cjs) | 两端系统权限变化 |
| P0 · **更新与回滚** | `●●● ●●● ○○○` | 已核对真实发布包，隔离目录演练切换，未实装 | 清单与 GitHub 记录交叉核对，用户级安装和回滚 | 机主批准 · 任务保护 · 可验证步骤 | [updates.test](../test/updates.test.cjs) · [update-sources](../test/update-sources.cjs) · [update-native](../test/update-native.cjs) · [maintenance-ui](../test/maintenance-ui.cjs) | 升级兼容性与失败恢复 |
| P1 · **智能体工具接口** | `●●● ●●● ○○○` | 22 项操作与旧接口共存 | 主进程核对来源、会话、屏幕和选择代次 | 独立授权 · 只按需读取 · 手动交接 | [agent-api.test](../test/agent-api.test.cjs) · [agent-operations](../test/agent-operations.cjs) · [device-actions](../test/device-actions.cjs) | 真实 Skydive 与第三方集成 |
| P1 · **窗口与焦点** | `●●● ●●● ○○○` | 编译 UIA 与 AX，内存编辑器通过 | 指定应用、控件类别与一次性焦点引用 | 机主选择应用 · 可选本机比对 · 不发标题和正文 | [agent-focus](../test/agent-focus.cjs) · [agent-operations](../test/agent-operations.cjs) | 实际密码框、焦点竞争和可访问性差异 |
| P1 · **本机 MCP 与交接** | `●●● ●●● ○○○` | 隔离客户端验证管道、暂停、到期和取消 | 单进程、单设备、单连接，写入前重新核验 | 默认关闭 · 固定期限 · 无远程调试 | [agent-mcp.test](../test/agent-mcp.test.cjs) · [agent-mcp](../test/agent-mcp.cjs) · [packaged-mcp](../test/packaged-mcp.cjs) | 实际调用程序、操作系统授权与安装入口 |
| P1 · **系统声音** | `●○○ ○○○ ○○○` | 音频默认关闭 | 系统回环与会话独立授权 | 不采麦克风 · 单向 · 本地静音 | — | 双向系统、输出设备、音画同步 |
| P1 · **小窗与独立屏** | `●○○ ○○○ ○○○` | 当前单窗口预览 | 仅查看投影与本地置顶 | 获准屏幕 · 低帧 · 无额外控制 | — | 多显示器窗口移动 |
| P1 · **截图与历史** | `●○○ ○○○ ○○○` | 当前仅脱敏诊断 | 显式保存、元数据历史可清除 | 逐次请求 · 不持续记录 · 来源可查 | — | 隐私与文件权限 |
| P1 · **客户端锁与超时** | `●○○ ○○○ ○○○` | 当前跟随系统锁、四小时上限 | 本地认证和到期提示 | 不可远程解锁 · 按需 · 明示暂停 | — | Windows Hello 与 Mac 身份验证 |
| P1 · **唤醒与虚拟屏** | `●○○ ○○○ ○○○` | 研究阶段，不安装驱动 | 硬件支持和单独签名审查 | 明确配置 · 默认关闭 · 不越过锁屏 | — | 网卡、驱动、签名、卸载 |
| P0 · **基准与任务对照** | `●●○ ●●○ ○○○` | 已能记录合成反馈，缺匹配实机样本 | 固定任务、保留失败、按环境分组 | 专用设备 · 单软件独立运行 · 逐步核验 | [benchmark.test](../test/benchmark.test.cjs) · [latency](../test/latency.cjs) | UU、Skydive 同条件对照 |

更新清单时同步维护两种语言。运行 `node scripts/acceptance.cjs` 生成页面，运行 `node scripts/acceptance.cjs --check` 检查差异。
