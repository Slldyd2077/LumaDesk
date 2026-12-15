# Security · 安全问题

Use [GitHub private vulnerability reporting](https://github.com/Slldyd2077/LumaDesk/security/advisories/new) when available. Otherwise request a private contact channel from a maintainer without posting details. Include the version, platform, affected permission boundary, and a minimal reproduction using synthetic content. Never attach a real invitation, credential, screen recording, or device address.

Read the [trust model](docs/pairing.md) before use. Preview builds are intended for supervised trials with trusted peers. If you suspect unexpected access, end the session on the host, close the app, revoke affected permissions and rotate any exposed credentials.

优先使用 [GitHub 私密漏洞报告](https://github.com/Slldyd2077/LumaDesk/security/advisories/new)。如入口尚未启用，请先联系维护者约定私下沟通方式。请说明版本、系统、受影响的权限边界和使用模拟内容的最小复现步骤。请勿公开真实邀请、凭据、录屏或设备地址。

试用前请阅读[信任边界](docs/pairing.zh-CN.md)。预览版供可信双方在场测试。怀疑异常访问时，在被控端断开、退出应用、撤销相关权限并更换可能泄露的凭据。


## Paired-device preview · 长期配对预览

[Protocol boundaries](docs/privacy.md) · [协议与数据边界](docs/privacy.zh-CN.md)

A grant is persistent until paused or revoked. Use the host emergency stop to end sharing and pause the associated grant. Revoke on the other machine if a computer or its local account has been lost. Treat OS-level automation and software running as the same user as part of the trusted endpoint. The independent agent API cannot approve or resume access.

长期配对在暂停或撤销前可持续有效。使用机主急停入口可以结束共享并暂停相应授权。设备丢失或系统账号失控时，在另一端撤销授权。系统级自动化与同一用户运行的其他软件属于端点信任边界。独立智能体接口不能批准或恢复访问。
