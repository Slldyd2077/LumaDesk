# My devices and long-term pairing

[简体中文](device-trust.zh-CN.md) · [Networking](pairing.md) · [Agents](agent-devices.md) · [Temporary assistance](../README.md)

## Choose the right connection

| | My devices | Temporary assistance |
| --- | --- | --- |
| Purpose | Your own computers or a relationship both owners explicitly trust | A single support call |
| First use | Compare fingerprints, access in both directions and an eight-digit pairing code | Check six digits and ask the host to approve this session |
| After approval | Both computers save a device. Sharing waits for someone to select Connect. | Only this session opens. One optional return request within five minutes still needs approval. |
| Next time | One click while both apps are running, the user is signed in and unlocked and access is valid | Request a new session |
| End access | Pause or unpair in device details | Disconnect |

Share links privately and verify the other person over a separate trusted channel. Cancel unexpected requests. Never let a stranger direct you to grant access or handle sensitive account information.

## Pair two computers

1. Open **Add device → Create pairing link**. In an existing library the action is **Pair a computer**. During an invitation the host can choose **Pair devices instead**. This replaces the temporary approval flow and requires fresh choices on both computers.
2. On the other computer, select **Add device**, paste the private link and review its service. Links expire after five minutes. Opening one grants no access.
3. Each owner chooses a display name. On each computer that may be viewed or controlled, explicitly enable **Allow this computer to be accessed**. Select up to four displays. Keyboard and mouse, independent agent access, file search and file transfer start off. Allow incoming access on both computers only if you want both directions.
4. For file access, enable control and search, then select a fresh folder in the system picker. Transfer requires a separate choice. LumaDesk rechecks the selected directory on future calls. A temporary folder grant is never inherited. Use a dedicated working folder.
5. Select **Review permissions**. Check the arrows, systems, fingerprints, displays and sensitive permissions in both directions. Compare the same eight digits. Both owners must confirm locally and accept their own native prompt. Cancel on any mismatch.
6. Both ends save the device and exchange signed receipts. Pairing starts no capture or input, does not browse files and does not enable startup. **Awaiting peer** means the peer has yet to confirm its save. Access stays blocked. If the other device failed to save, unpair the incomplete record and resolve credential access before retrying.

## Everyday use

Select **Connect** to verify the identity, direction, permissions and available displays again. A device stays in your library across network loss and restarts. Returning online never starts a call. Search, rename or pin a computer and switch between grid and list. Ordering is applied on explicit selection. A presence update cannot move another device under your pointer.

From a viewer, use **Add computer** to choose a saved device. Keep up to four computers connected and save more in your library. Choosing an existing session brings it forward. Switching releases old inputs and waits for a frame on the selected display. After a foreground disconnect, any remaining preview stays in local mode until you explicitly resume. **F6** returns focus to local controls.

| Action | Result |
| --- | --- |
| Disconnect | Keep the device and its grant for the next request. |
| Pause access | End access immediately and block new requests. Only the owner who paused it can resume locally. |
| Emergency stop | Use the floating strip or host shortcut. Sharing ends and the associated grant pauses. Use ⌘⌥⇧D on Mac or Ctrl+Alt+Shift+D on Windows. |
| Unpair | Invalidate both directions locally. Keep a signed revocation to deliver even if the peer is offline. New access requires pairing again. |
| Remove | Clear the local entry. If access still exists, confirmation also unpairs the computers. |
| Lock, sleep or quit | End active sessions. Sign in and unlock locally. There is no path through the login screen, UAC or OS permission prompts. |

Changing network addresses preserves identity. LAN discovery requires multicast connectivity. Optional public signaling or a self-hosted WSS service supports cross-network negotiation. Restricted networks may require temporary TURN credentials. The discovery service is bound to the grant. Pair again to change it. A local outage or signaling failure is reported separately from a peer going offline.

## Read the status

- **Online** confirms a recent authenticated response. Permissions, lock state, availability and displays are checked separately. Lock and sleep require an explicit OS event or authenticated report.
- **Offline** keeps names, timestamps, notes and order. Open details to check again. There is no stale desktop preview.
- **Permission needed** means you should check screen recording and accessibility. Changes to identity, displays or the selected folder stop access. LumaDesk will not substitute the main display or a different folder.
- **Connected** means the session exists. The viewer still gates input on a fresh frame after a switch.
- **General settings** offers opt-in background presence and launch at sign-in. Both start disabled. Quit takes precedence.

## References and limitations

The design draws on the [RustDesk address book](https://rustdesk.com/docs/en/self-host/rustdesk-server-pro/address-book/) and [TeamViewer device access](https://www.teamviewer.com/en-us/global/support/knowledge-base/teamviewer-remote/deployment/mass-deployment-user-guide/grant-easy-access-to-your-devices-and-device-groups-10-10/). The UU comparison comes from field observations without a matched benchmark.

[Privacy and protocol boundaries](privacy.md) covers credentials, networking and recovery. The [original review lab](../review/devices/README.md) remains a separate simulator. It cannot authorize a production connection.
