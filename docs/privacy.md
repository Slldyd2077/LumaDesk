# Device privacy and protocol boundaries

[简体中文](privacy.zh-CN.md) · [My devices](device-trust.md) · [Network setup](pairing.md) · [Report an issue](../SECURITY.md)

## What stays on this computer

No account is required. Opening an empty library creates no device identity, grants, launch item or discovery connection. Once both owners sign, a per-user, versioned SQLite database in Electron’s user-data directory stores encrypted device records. Each record includes the original and local names, platform, icon selection, version at pairing, fingerprint, scope, dates, pause state, order, last display and preferred quality. Display names, addresses and invitation numbers are never identities.

On Mac, the app encrypts the stable signing and key-agreement identity through the system provider before storing the protected payload in the login keychain. Windows uses DPAPI. Grant keys are separate from the device identity. Each pairing has a system credential item, bound to both the local public identity and the grant. Its encrypted payload holds the regular call key and, only when allowed by the other owner, an independent agent call key. These are different signing keys inside one grant item. Paused state is checked in the OS item and in the device record. The directory encryption key and signaling identity use different derivation contexts.

Startup and background controls are opt-in. The window can be reopened from the menu bar or tray. An explicit quit stops availability. Neither setting bypasses login, a locked screen, elevated prompts, screen-recording permission or accessibility permission. The app does not install a service.

## What crosses the network

| Path | What the other side or service can observe |
| --- | --- |
| Temporary invitation | A private five-minute link carries the destination and a one-time secret. Anyone holding it can request a session. Clipboard history, chat previews and URL handlers may retain a copy. |
| Long-term enrollment | Two private endpoints exchange signed device cards with a display name, OS, version, public keys, route, permissions, approved monitor descriptions and the shared folder’s name when applicable. The absolute folder path stays local. |
| Idle LAN discovery | Pair-specific authenticated encrypted datagrams on IPv4 multicast 239.255.76.68, UDP 48716. Network observers may see addresses, timing, volume and pseudonymous routing tags. There is no list of unpaired devices. |
| Public PeerJS | One WSS link to the [shared service](https://peerjs.com/server/cloud) per client. It sees network addresses, pseudonymous mailbox IDs, timing and volume. A provider or another user may interfere with routing. A mailbox is never proof of identity or permission. |
| Self-hosted WSS | One authenticated mailbox per client per server. Registration proves possession of that mailbox key. The server forwards opaque messages and keeps active sockets in memory. It cannot grant access. |
| Active session | The peers exchange protected WebRTC descriptions and addresses. Secure web signaling also uses Cloudflare STUN. A configured relay can observe network metadata and encrypted traffic. The approved viewer can see the selected screens and the information displayed on them. |

Periodic probes carry no desktop image, file contents or input. A short lease is renewed only by an authenticated response to a fresh probe. Sleep and lock are explicit reports. No reply alone cannot distinguish all causes of an outage. A known service or local network failure is shown separately. An authenticated peer can still have no control permission. Public infrastructure provides no uptime guarantee.

## Authorization model

1. Both clients commit to their own proposal digest before revealing their signed cards. The comparison code covers both random contributions, identities, directions, choices and the original encrypted exchange. A code belongs to one attempt. Verify it through a separate channel. Both owners confirm in native dialogs with Cancel selected by default.
2. Signed consent and storage receipts are bound to the complete relationship. A missing final receipt keeps access disabled until the authenticated peer supplies it. Pairing alone does not start capture. There is no reusable remote password.
3. Each user-initiated call signs its origin and grant, exchanges fresh ephemeral X25519 contributions and challenges, and derives a one-use channel secret with HKDF-SHA-256. The host verifies its own grant and system permissions. Encrypted WebRTC signaling binds the session, directions and selected displays. Late replies and stale routes are rejected.
4. The host rechecks the active grant on input, file operations, capture and display selection. Input is released on a switch. The selected route needs a matching generation and a presented frame. The host stop strip and emergency shortcut stay available.
5. Unpair commits the local denial, signed revocation and pending credential deletion in one database transaction. The system item is then erased separately. If that fails, deletion retries at startup. The revocation is retried until acknowledged. Removing a visible device may leave a minimal denial or delivery record to prevent a silent restoration of access.

## Limits of this preview

- A selected monitor is a sharing boundary. Keyboard input acts on the operating system’s focused application. File restrictions apply to the file panel. A guest with full control has the user’s ordinary access to apps, including other file pickers. Choose trusted devices and separate test accounts.
- An independent agent credential authorizes only its own channel. A visual automation program driving the system desktop can produce real clicks. The app cannot determine who is physically holding the mouse. An agent must never approve its own access. Protect local accounts and do not allow untrusted programs to run as the same user.
- The [Windows privacy boundary](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) is the logged-in account. Local software running under that account may have access to stored secrets. The Mac build is ad hoc signed, without Developer ID notarization. Keychain access can require fresh OS consent after an upgrade. Do not disable protection or grant an unknown app permanent access.
- A restored database alone cannot reinstate a deleted OS key. Restoring an entire machine and its credential store to an earlier point is outside this local rollback defense. After a device loss or a full backup restore, revoke the old relationship from the other computer and pair again. Reinstalling the OS can change identity. A matching name never restores access.
- The app provides no protection from a compromised endpoint, denial of service or a hostile OS administrator. This preview has had defensive code review and regression testing, not external cryptographic certification.

## Local agent tools

[Optional MCP](mcp.md) retains the parent process identity and approval scope in memory for this connection. Process checks stay local. Third-party clients may retain device names, fingerprints, approved apps, relative file paths, proposed text and transfer receipts. Review their logging and data handling. Focus tools withhold window titles and field contents. Information visible in a shared video can still be seen. Close sensitive windows in advance.

## Implementation references

See [Node.js cryptography](https://nodejs.org/download/release/v24.22.2/docs/api/crypto.html), [HKDF](https://www.rfc-editor.org/rfc/rfc5869.html), [hash commitment considerations](https://www.rfc-editor.org/rfc/rfc6189.html#section-4.4.1.1), [Apple Keychain Services](https://developer.apple.com/documentation/security/keychain-services), [Windows generic credentials](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw) and [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).
