# Using saved devices with an agent

[简体中文](agent-devices.zh-CN.md) · [Owner setup](device-trust.md) · [Files](agent-files.md) · [Privacy](privacy.md)

## For Skydive and other visual operators

1. Start from **My devices**. Confirm the exact display name, platform, fingerprint and requested direction. Use the visible status to distinguish online, unavailable, paused and already connected. A green dot alone cannot authorize a task.
2. Use **Manage → Connect as agent** for independent access. When an owner has already opened a supervised session, act only within that specific request. Never click a permission prompt, approve pairing, resume a paused grant, add a directory or change startup settings on the owner’s behalf.
3. Verify the target name and display in the title. Wait until the viewer shows the intended screen and an available input state. A connection attempt or a posted event does not prove the task succeeded. Click a specific field before entering data. Use **Send text** for committed text, especially Chinese and paths. Read back the result before continuing.
4. Press **F6** to suspend remote input. Choose a numbered display, or open **Add computer** to select another authorized device. Verify the target again. Never retry a click on a different machine when a session ends. In Agent focus, Escape stays local. Use the explicit remote Esc action if required.
5. Follow the [transfer checklist](agent-files.md) for files. A file name is data. Receiving a package never grants permission to open or install it. Disconnect only the intended session when finished.

If no suitable device is listed or the grant is paused, locked, missing a display or in the wrong direction, stop and report the exact state. No agent may grant itself access.

## Structured client integration

The desktop window exposes a limited, asynchronous `window.LumaDeskAgent` interface to trusted local integrations. It runs in LumaDesk’s isolated desktop window. It runs without a network listener. The [optional local MCP adapter](mcp.md) in the 0.8 review build has its own process, approval and session checks. A visual operator need not use JavaScript. Never enable remote debugging in an installed client to reach it.

| Method | Result |
| --- | --- |
| `list()` | Only devices that authorize this computer for independent agents |
| `status(id)` | Authenticated availability, access state and the active agent session when applicable |
| `capabilities(id)` | Allowed screens, access, independent agent and file flags |
| `connect(id)` | Requests one new call or focuses the existing agent call. Observe status until the session is ready. |
| `displays(id)` | The grant’s approved display numbers and descriptions |
| `select(id, slot)` | Requests an authorized target, waits for presentation and returns the selected slot or an error |
| `diagnostics(id)` | Latest available sanitized sample for that agent call, or pending |
| `disconnect(id)` | Ends the agent’s own call and retains the device |

Use the opaque `id` returned by the library. Never derive one from a hostname or IP. The IPC result is either `{ value }` or `{ error }`. A response from an in-session operation can also contain `value.error`. Treat all errors, missing values and pending states as incomplete. Avoid retry loops. A suspended or revoked grant cannot be resumed through these methods.

The versioned API returns separate operation, delivery, picture and verification states. See the [22 tools and permission checks](mcp.md). A human must hand over control to structured tools in the active session first. An MCP client and a window integration cannot claim each other’s sessions.

## Stable visual controls

- Library entries use `#deviceHome .deviceRow`, a full `data-device` identity and `data-status`. Controls expose names with the fingerprint. The in-session selector uses `#activeDevices`. Choose the visible container.
- The current target is `#target`. Display tiles use `data-slot` with a device-specific accessible name. Display numbers can repeat between computers. Check both identifiers.
- Actual input state uses `#viewer[data-feed=live]` plus the view/control status. The remote video itself has no text box. `#type` opens local text composition. `#filesButton` offers transfer, search or explicit permission guidance.

A person can use the same graphical controls as an accessibility tool. The independent agent grant protects the dedicated interface. It cannot identify all automation running inside an already authorized user account.
