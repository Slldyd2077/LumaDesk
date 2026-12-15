# Paired devices · Design review

[简体中文](device-trust.zh-CN.md) · [One-time invitations](pairing.md) · [Simulator](../review/devices/README.md)

**Review scope**　Two simulated devices only. The shipping desktop app has no persistent trust entry point. The simulator uses no system keychain, installed service, public signaling, screen capture or OS input. Closing it destroys its state. Real-device activation requires a separate owner decision.

## Two paths

One-time invitations stay the default. A fresh five-minute invitation requires a code check and host approval. A one-use return request still requires approval. Neither can silently become a pairing.

The host separately chooses displays, view or control access, and whether to allow a dedicated agent connection. The controller requests pairing. Both people compare direction, device fingerprints, scope and the same six digits and independently approve. A decline, lock, expiry or lone approval grants no access. Pairing ends without a live session.

Later the controller clicks **Connect** once. The host must be running, online and unlocked, with matching authorization. Both ends display the session and a stop control. There is no startup service, system unlock or file grant. Reverse control requires separate consent. Unselected displays are never used as fallback targets. Real OS keyboard focus is global and selecting a screen cannot isolate applications.

An agent can read state and invoke an explicitly permitted agent connection. It cannot sign approvals, resume a suspended grant or promote view-only access. GUI automation driving human-facing buttons can be indistinguishable from a user's clicks. Button labels cannot authenticate an operator.

| State or action | Effect |
| --- | --- |
| Pending | No access. The one-use offer expires after five minutes. Names are descriptive only. |
| Paired | A fresh mutual handshake checks direction, scope and requester type on each connection. |
| Offline, locked or restarting | End the session and discard outstanding requests. Click Connect again after recovery. |
| Paused | Cancel requests and active access. Pause survives a simulated restart until the local owner resumes. |
| Display mismatch | Disconnect. Never substitute a different display. Review changed scope before reconnecting. |
| Disconnect or emergency stop | Disconnect keeps the grant. Host emergency stop also pauses it. |
| Revoke | End access locally and erase the pair key. Keep only a signed revocation notice for delivery after an outage. Reconnection requires a new pairing. |

## Implementation boundary

Each endpoint owns a separate state machine and a replaceable vault. Every pairing gets distinct Ed25519 identities. Both signatures bind the grant digest. Fresh random challenges, ephemeral X25519 key pairs, signed responses and HKDF-SHA-256 establish new session material on every request. The host rechecks the grant, active session and display before delivering input. The shipping desktop cannot accept simulator messages.

The design draws on [Syncthing's device identity](https://docs.syncthing.net/users/security.html), [Node crypto](https://nodejs.org/api/crypto.html) and [HKDF](https://www.rfc-editor.org/rfc/rfc5869.html). This is a review protocol without an independent cryptographic audit. Review channel binding, initial code comparison, replay resistance, rate limits, rollback and denial of service before a network implementation.

The simulator keeps encrypted records in memory and simulates unlocking the vault after a restart. Real devices need stable signing and OS-backed key storage. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) uses the macOS Keychain. Test signing continuity across upgrades. Windows DPAPI does not isolate apps in the same login session. Storage failures, identity recovery, offline revocation, local approvals during control, account switching and device discovery remain real-device review items. Never enable real pairing automatically.
