# 0.8.0 capabilities and limits

[简体中文](features.zh-CN.md) · [Update and retest](retest.md) · [Field observations](field-note.md)

| Task | Where to find it | Verify on the actual computers |
| --- | --- | --- |
| My devices | Both owners confirm an eight-digit code and each direction once. Connect without another prompt while the grant is valid. Pause, unpair or remove through Manage. | Check OS permission dialogs, network changes and availability. [Device guide](device-trust.md) |
| Temporary return | The host can allow one new request within five minutes after the viewer disconnects. Each request gets a new code and approval. | Cross-network routes, address changes and cancellation. No permanent password or automatic upgrade to trusted access. |
| Multiple computers and displays | Up to four computers and up to four host-approved displays per computer. Background previews target 2 fps and 480 pixels in width. Press F6 then use arrows or a number. Input waits for a presented frame. | Real device labels, mixed DPI and foreground focus. Selecting a display does not move applications onto it. |
| Identify displays | The host can flash a number on each display. Windows device numbers are used when physical bounds match uniquely. Otherwise the app keeps session-local numbers. | Compare monitor label, primary marker, dimensions and scaling. Windows Settings or another client may use a different order. |
| View only | The host can restrict the session to viewing. A controller can separately pause local input with F6 or the shortcuts menu. | Local pause does not change the original grant. |
| Keys and agents | Map Mac Command to Ctrl without changing physical Ctrl. Agent focus keeps Escape and Mac Command+D local. Use Esc ↗ for remote Escape. Choose literal typing or Send text for composed input. | IME behavior, application shortcuts and Skydive event order. The video itself is not a text field. |
| Paths and windows | Windows shortcuts open Explorer, focus the address bar or search the folder. Send a path types one line without submitting. Diagnostics can show the Windows foreground category without a window title. | Confirm focus and contents visually. A posted event does not prove a particular field was active. |
| Find a file | During approval, the host can select one folder for filename search. Results include relative paths, size and modification time. Show in folder asks the file manager to highlight an item without executing it. | The file manager may only show the enclosing folder. |
| File queue | With separate transfer consent, press F6 then F, choose a local folder and check the direction. Select, drag or batch files and folders between the panes. Progress counts acknowledged writes. Completion requires matching SHA-256 and a save receipt. | Existing files are retained. Paired transfers may be resumed manually while both apps stay open. [Limits and verification](agent-files.md). |
| Performance | Use standard buffering on unstable Wi-Fi. Open the status at top left for per-display limits, capture and video statistics, queueing, losses, buffering, decode, presentation and input receipts. Save up to 120 redacted samples. | WebRTC negotiates codecs. Hardware HEVC and a particular capture backend such as DXGI are not guaranteed. RTT and presentation estimates are not interchangeable with UU frame latency. |

## Independent permissions and recovery

- [Clipboard](clipboard.md) is off by default. Each end chooses its direction, repeated access and synchronization. Independent agent connections do not inherit clipboard access.
- Picture settings retain quality, frame rate, bitrate, zoom and codec preferences per device and display. A brief interruption freezes input. Resume only after identity, scope, target and a new picture are checked.
- [In-app review](updates.md) checks the release on demand. An unverified download or active session blocks installation. Check the installed version and permissions afterward.
- [Local agent tools](mcp.md) default to off. The owner checks the client and device, then hands over within the session. Focus checks omit titles, passwords and field contents.
- Valid input and authorized transfer progress reset the 30-minute idle clock in controlled sessions. Tools have no keepalive method. The four-hour limit remains in effect.

## Folder access

The file panel is unavailable without an explicit selection, in a view-only connection or with older peers. Search is separate from transfer consent. Switching screens pauses the queue. Ending a temporary session clears its directory. A paired grant rechecks the specifically approved directory before each call. Searches skip dot-prefixed entries, symlinks, junctions and multi-linked files. Searches stop at 20,000 entries, approximately four seconds or 120 matches and indicate partial results.

Folder restrictions govern the file panel. Full mouse and keyboard access still lets someone use applications with the current user's privileges. Choose trusted peers and separate test accounts for sensitive work.
