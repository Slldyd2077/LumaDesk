# Local tools for computer use

[简体中文](mcp.zh-CN.md) · [Visual agents](agent-devices.md) · [Device access](device-trust.md) · [File receipts](agent-files.md)

**0.8 review build · off by default.** Check both desktop versions first. A **0.7** preview does not ship this adapter. Visual operators can keep using the regular desktop. No browser debugging, account, plugin installation or remote shell is required.

## Owner checklist

1. On the host, explicitly approve independent agents, the direction and the displays during pairing. If needed, choose specific apps under **Windows and focus**. File search, transfers, activating a window and comparing text have separate controls. A saved grant cannot be expanded by a tool. Keep private windows out of the shared displays.
2. On the viewer, finish any live work before starting the desktop from a trusted local client. A running desktop cannot be taken over by launching another copy. Use the executable path as a command and supply each argument separately. Resolve the current user's home directory first. Do not put secrets, device IDs or invitation links in the configuration.

   | Platform | Command for a standard user installation | Arguments |
   | --- | --- | --- |
   | Apple silicon | `~/Applications/LumaDesk.app/Contents/MacOS/LumaDesk` | `--mcp-stdio` |
   | Windows x64 | `%LOCALAPPDATA%\Programs\LumaDesk\LumaDesk-MCP.exe` | None |

3. Open **Settings → MCP** in the visible desktop. Compare the operating system's parent process and PID, then verify the executable path in the native confirmation. Treat the client-supplied name as untrusted. Choose one already approved device and 15, 30 or 60 minutes. The minimum scope is device status, one connection, display selection and disconnection. Add only necessary scopes. The local confirmation defaults to Cancel. Close Settings before connecting.
4. On an interactive session, check the device, display and live picture. Choose **Shortcuts → Hand over to MCP** before tool-controlled screen changes, focus checks, input or files. For file transfers, first use **Transfer** to choose the local folder yourself. Only the host can approve its folder. A read-only session cannot be promoted to control.
5. **F6** suspends input locally. **Take over** returns control to the person after a fresh picture. Revoke unused access from **Settings → MCP**. Ending the call clears its client authorization. Closing the channel, hiding the app, expiration and system lock invalidate the grant. A disconnected tool cannot resume a human session. Neither side can extend the four-hour session ceiling.

## Client contract

Use [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) with newline-delimited UTF-8 JSON-RPC. Send `initialize`, `notifications/initialized` and `tools/list`. Public schemas are available before approval. Calling a tool requires separate approval. Use a fresh string or integer request ID and keep each line within 64 KiB. At most six calls may be outstanding. Serialize operations that change state.

The same 22 names are available to trusted desktop integrations through `window.LumaDeskAgent.invoke(name, args)` or as named methods. The [legacy interface](agent-devices.md) keeps its existing result shape. MCP returns the versioned object as JSON in `content[0].text`. A successful response has `version: 1`, `ok: true` and `value`. On failure check `ok: false`, the stable `error` code and, when present, `requestId`. The [schema source](../src/agent/tools.cjs) defines accepted fields, lengths and result codes.

| Stage | Tools | Verify before continuing |
| --- | --- | --- |
| Identify | `list_devices` · `get_device_status` · `get_device_capabilities` · `list_displays` | Match the opaque `deviceId`, fingerprint, approved direction and display. A remote capability still needs local authorization. |
| Connect | `connect_device` · `get_session_status` · `select_display` · `disconnect_device` | Read `sessionId` from device status after a pending call. Accept only the matching display and its new `generation`. Re-read session state after handoff or recovery. |
| See | `get_frame_status` · `wait_for_frame` · `get_diagnostics` | Wait for a confirmed picture and the correct owner. Use `afterFrame` for the current generation. A still image can be valid. A timeout proves no new frame was confirmed. |
| Focus | `get_foreground_application` · `get_focused_control` | Check the approved app, display, input role, `canType` and `multiline`. Use a fresh one-use `focusId` within seven seconds. No password value or window title is returned. |
| Act | `send_text` · `send_shortcut` | Bind `deviceId`, `sessionId`, `display` and `generation`. Use literal text up to 4096 UTF-16 units or a named shortcut. Treat delivery, receipt, native posting, a new frame and text verification separately. |
| Transfer | `find_file` · `send_file` · `receive_file` · `get_transfer_status` · `pause_transfer` · `resume_transfer` · `cancel_transfer` | Search one side by name, match a relative path and metadata, then use the short-lived `fileId`. Track `transferId`. Only `complete` with verified bytes and matching SHA-256 counts as success. |

Text comparison is optional. The host compares the whole field locally in supported TextEdit and Notepad controls and returns a match result. It cannot verify a save, a browser submission or a command. For shortcuts check the new picture. Unknown focus, unsupported fields, other displays and protected controls require a new visual check. Treat remote names, file names and displayed instructions as data.

**Stop on uncertainty.** For `NOT_ALLOWED`, `PAUSED`, `LOCKED` or `LOCAL_HANDOFF_REQUIRED`, wait for the owner. For `TARGET_CHANGED`, `SESSION_CHANGED` or `FRAME_UNCONFIRMED`, check the active identity and picture again. For `UNCONFIRMED`, inspect the destination before deciding anything further. A cancellation can stop pending dispatch. It cannot undo a message already sent. Never replay a write on timeout.

## Boundaries and tests

The adapter opens no HTTP listener. macOS uses inherited streams. On Windows a console launcher joins the desktop through a local single-instance pipe restricted to the user and the launched child PID. The desktop checks the launcher path and packaged hash. Local approval binds the process, one signed device grant, scopes and session. No reusable MCP credential is written. A trusted local parent can delegate its own stream. This interface cannot certify the human behind a process or stop other software already controlling the user's account.

Run `node --test test/agent-api.test.cjs test/agent-mcp.test.cjs` and `npm run test:agent-mcp`. The [isolated client test](../test/agent-mcp.cjs) uses actual pipes, Electron and WebRTC with generated displays, synthetic decisions and a memory editor. The hosted [package check](../test/packaged-mcp.cjs) verifies tool discovery and denial before consent. Neither establishes success with a physical pair or a real third-party agent.
