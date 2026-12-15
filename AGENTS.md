# Install LumaDesk · 智能体安装入口

[简体中文](#中文安装说明) · [Pinned release and SHA-256](install.json) · [User guide](README.md)

**Review-only request?** Use `-VerifyOnly` or `--verify-only` and stop. If the environment treats the binary as an unknown source, obtain the owner's explicit approval for that specific installation or launch. Never bypass an OS prompt. [Review and rollback](docs/retest.md)

## Install for the current user

Use this procedure when the user asks to install the app. Installation ends when the app is present and verified. It does not authorize a remote session. No Node.js, compiler, administrator access or account on LumaDesk is needed.

1. Check the target machine, OS and architecture. Use the target user's ordinary shell. Use the public [Slldyd2077/LumaDesk](https://github.com/Slldyd2077/LumaDesk) repository. No GitHub account is required for direct downloads. Use main for the latest verified preview. Never use releases/latest or mix a source checkout with another tag’s manifest. Never request a token in chat.
2. Read [install.json](install.json) and the matching helper. Run **one** command from the repository root. It checks for an existing installation, downloads the pinned binary if needed, verifies byte count and SHA-256, then installs and checks the version.
3. Report the status, version, platform and any signing limitation. Stop before launching, granting OS permissions, creating an invitation or approving access unless the user separately requests the appropriate next step. The host owner approves pairing or temporary access personally. Never grant or resume access on their behalf.

| Target | Command | Result location |
| --- | --- | --- |
| Windows x64, PowerShell 5.1+ | `powershell.exe -NoProfile -File .\scripts\install.ps1` | `%LOCALAPPDATA%\Programs\LumaDesk\LumaDesk.exe` |
| Apple silicon, macOS 13+ | `bash scripts/install.sh` | `~/Applications/LumaDesk.app` |

**Offline or GUI-only** · Append `-Package "C:\path\LumaDesk-Setup-x64.exe"` or `--package "/path/to/archive.zip"` to use a file already transferred to this machine. Without a shell, use [the release page](https://github.com/Slldyd2077/LumaDesk/releases), match both filename and version to the manifest, and have the user verify the checksum if the UI cannot. If the device policy blocks the unsigned Windows installer or ad hoc signed, unnotarized Mac app, leave that decision to the owner. Never turn off protection.

| Need | Windows | macOS |
| --- | --- | --- |
| Read installed version only | `-Status` | `--status` |
| Check the package without installing | `-VerifyOnly` | `--verify-only` |
| Explicitly authorized upgrade after quitting | `-Update` | `--update` |

The final stdout line is JSON. Exit 0 with `installed` or `already_installed` confirms an installation. `verified` only confirms package bytes. On nonzero exit, report the error. For `release_unavailable`, check access or use an offline file. For a size or digest mismatch, discard that copy and stop. Never install a mismatch or downgrade. Do not close a running session, approve remote control, or share an invitation on the user's behalf.

## 中文安装说明

**只要求审查时**，使用 `-VerifyOnly` 或 `--verify-only`，核对后停止。如果环境将程序识别为未知来源，安装或运行前应逐次获得机主明确同意。不要绕过系统提示。[更新与回退](docs/retest.zh-CN.md)

用户要求安装时，在**要安装的那台电脑**上使用当前用户身份。安装完成即停，不需要 Node.js、编译器、管理员权限或 LumaDesk 账号。可从公开仓库直接下载安装包，无需 GitHub 账号。最新已验证预览版以 main 的安装清单为准。不要使用 releases/latest，也不要混用不同标签的清单和脚本。请勿在聊天里索要令牌。

1. 核对目标系统与架构，读取 [install.json](install.json) 和对应脚本。在仓库根目录只运行上表中匹配的一条命令。
2. 脚本会先检查现有安装，再按清单下载、核对字节数和 SHA-256、安装并读回版本。用 UU 等工具传过来的文件也能安装，Windows 追加 `-Package "安装包完整路径"`，Mac 追加 `--package "压缩包完整路径"`。
3. 只有图形界面时，从[发布页](https://github.com/Slldyd2077/LumaDesk/releases)选择清单指定的版本和文件。无法核对哈希时请机主核对。Windows 包尚未签名，Mac 仅有本地临时签名，未经 Apple 公证。系统拦截时交给机主处理，保留所有安全设置。
4. 读取最后一行 JSON。退出码为 0 且状态为 `installed` 或 `already_installed` 才算安装成功。`verified` 只代表文件通过校验。下载受限时检查仓库权限或改用离线文件。大小或哈希不符时停止。只有用户要求升级且程序已退出，才使用上表中的升级选项。
5. 告知用户平台、版本、安装结果和签名限制。不要自行结束会话、启动共享、传递邀请或授予系统权限。长期配对或临时访问由机主本人批准。不要代为恢复、扩大权限。

## My devices · 我的设备

[Agent access](docs/agent-devices.md) · [智能体使用](docs/agent-devices.zh-CN.md) · [Owner guide](docs/device-trust.md)

Installation alone grants no device access. With a separate request, match the full identity and system of a device already approved for independent agents. Use **Manage → Connect as agent** and verify a fresh frame and the intended display. Stop if the device is missing, paused, unapproved, locked or ambiguous. Never use a human connection as a fallback. Never create a pairing, accept a native prompt, change startup preferences or approve a folder on the owner’s behalf.

安装不授权远程连接。另有明确操作请求时，核对已经允许独立智能体连接的设备身份和系统，使用「管理设备 → 智能体连接」，确认目标屏幕和最新画面。设备缺失、暂停、未授权、锁定或无法区分时停止操作。不要改用普通连接绕过限制，不代机主配对、批准系统提示、修改启动设置或选择共享目录。

### Structured tools · 结构化工具

For a client that supports the optional [MCP adapter](docs/mcp.md), the user chooses the process and scope. Never start a second app to take over an active task. Do not configure, approve or resume an agent on the owner's behalf. Verify one device, session, display, generation and focus before writing. When a result is unconfirmed, inspect the destination and stop automatic retries.

如果客户端支持[本机 MCP](docs/mcp.zh-CN.md)，由机主本人选择程序和允许范围。不要启动第二份程序接管任务，不代机主配置、批准或恢复智能体权限。输入前核对设备、会话、屏幕、选择代次和焦点。结果未确认时先核对目标，停止自动重试。

## Sending and receiving · 文件收发

[Agent transfer guide](docs/agent-files.md) · [智能体收发指南](docs/agent-files.zh-CN.md)

Open **Transfer** or **F6**, then **F**. Verify the active device, direction, exact source path and destination folder. Wait for **Saved and verified** and the SHA-256 receipt. A transfer never authorizes opening, running or installing the file. If permission is missing, stop and ask the host.

点「收发」或先按 F6 再按 F。核对设备、方向、源文件相对路径和目标文件夹。等待「已保存并校验」并核对 SHA-256 回执。传输完成不代表获准打开、运行或安装文件。权限不足时请停下，由被控人决定。

## Development · 开发

For source changes, use the [contribution guide](CONTRIBUTING.md). Installer pins describe the published binaries and can lag the development version. Do not repoint them until release assets have been downloaded and checked.

开发请看[贡献指南](CONTRIBUTING.md)。安装清单对应已发布的二进制文件，版本可以落后于开发分支。只有读回发布附件并完成校验后才能更新清单。

### Product design · 产品设计

Before implementing any new feature, review its host screen as a whole. Read [Design system](docs/design.md) or [设计系统](docs/design.zh-CN.md). Define the visual hierarchy, interaction flow, runtime cost and agent path together. Reuse semantic tokens and shared controls. Integrate or remove redundant actions instead of appending buttons, copy and dialogs. Keep stable automation IDs, keyboard behavior, authorization boundaries and the video coordinate system.

每次新增功能前先复核所在页面。一起设计视觉层级、交互路径、性能开销和智能体操作方式。复用令牌与共享组件。合并重复入口，避免继续堆叠按钮、说明和弹窗。保留自动化定位、快捷键、权限边界和远控画面坐标。

For each major feature, revisit composition, information order, spacing rhythm and task efficiency after implementation. Record before and after evidence, actual task outcomes, focus and geometry checks, measured cost and remaining gaps. Test Windows and macOS, both languages, themes, high DPI and compact windows. Use synthetic data for recordings. Never publish private captures, real invitations or credentials.

每个重大功能完成后，再审一次整体构图、信息顺序、视觉节奏和操作效率。记录前后对照、真实任务结果、焦点与热区稳定性、实测开销和未验证项。覆盖 Windows、macOS、中英文、深浅色、高 DPI 与窄窗。用合成数据录制，不公开个人画面、真实邀请或凭据。
