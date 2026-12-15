# Contributing · 参与开发

Use a focused branch. Include the issue, rationale, tests, and remaining limitations in your pull request. Keep the English and Chinese guides in sync. Confirm the provenance and license of any new dependency.

Run the [build checks](README.md#build-and-verify). Input changes need tests for lost focus and disconnection. Pairing changes must preserve explicit host approval, view-only isolation and local stop. Test UI changes in light and dark mode, both languages and narrow windows. Never commit live credentials, recordings, invitations or personal test data.

每项改动使用独立分支。请在合并请求中说明问题、改动理由、已做的验证和现有局限。同步更新中英文文档，并检查新增依赖的来源和许可。

运行[构建验证](README.zh-CN.md#构建与验证)。涉及键鼠时覆盖失焦和断开。改配对流程时保留被控端明确批准、仅查看隔离和本地断开。界面请检查中英文、深浅色和窄窗口。勿提交真实凭据、录屏、邀请或个人测试数据。

## Feature review · 功能复核

Use the [design system](docs/design.md) and [review checklist](docs/design.md#feature-review) for every change that adds an action or state. Describe the user's goal and the action it replaces, where it lives, what confirms success, the failure and recovery path, the agent-visible name, and what was measured. For major features, repeat the review after implementation on the complete screen with real task sequences. Include anonymized evidence and disclose anything untested.

每次增加操作或状态时按[设计系统](docs/design.zh-CN.md)复核。说明任务目标、现有入口如何整合、何时确认成功、失败后怎样恢复、智能体如何识别和实际测量了哪些开销。重大功能实现后需回到完整页面，重新检查视觉层级、节奏、任务效率与布局连续性。验收材料要脱敏，明确尚未验证的情况。

## Desktop releases · 双端预览发布

For a release-ready change, bump the three-part version in package.json and package-lock.json together. Keep install.json pinned to the last public build. Run **Verified desktop previews** on the review branch for a dry run. Merge the reviewed revision into main only after reviewing permission and security changes. Main builds and tests both desktops, publishes a prerelease and advances download links after anonymous read-back. A green feature-specific job alone does not publish.

交付前同步递增 package.json 和 package-lock.json 的三段版本号。保留上一公开版的 install.json。先在审查分支手动运行 **Verified desktop previews**，核对权限和安全改动后再合入 main。主分支自动验收双端、发布预览、匿名回读，最后更新下载入口。专项测试通过不代表已经发版。

- The release tag includes the generated manifest and both READMEs. No manual tags, stable-channel promotion or moving old tags. Use a new patch version for changed bytes.
- 每日自动核对公开附件与发布标签，并在干净运行器安装。检查 Actions 的 result 和两个 acceptance 任务。下载或安装失败时保留旧入口，先查日志。打标签前的基础设施故障可重跑。标签已存在时先比对提交和附件，禁止覆盖，修订包递增补丁版本。
- Public checksum matches establish byte identity only. Windows remains unsigned and macOS ad hoc signed without notarization. Do not bypass operating-system prompts or automate remote grants.
