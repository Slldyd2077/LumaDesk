# First Mac-to-Windows field trial

[简体中文](field-note.zh-CN.md) · [Paired test](comparison.md)

December 15, 2026. Windows ran 0.1.2. The Mac version at the time was not recorded.

| Evidence | Report |
| --- | --- |
| Working actions | Click, scroll, open WeChat, select all with Command mapped to Ctrl after focusing the field, and return to the desktop. |
| Toolbar observations | P2P, VP9, about 3–35 ms RTT and 8–27 fps during activity. Resolution changed from 2560 × 1440 to 1707 × 960. No continuous trace was collected. |
| User impression | The session felt less responsive than UU. Some actions took several seconds to show a result. No matched UU frame rate or end-to-end latency measurement is available. |
| Text mismatch | A browser search field displayed `LUMADESKTEST` instead of `LumaDesk test`. Input channel, keyboard layout, modifier state and IME were not recorded. |
| Reverse connection | The codes matched when Windows first tried to view the Mac. Screen recording was disabled on the Mac. Granting permission, restarting the app and creating a fresh invitation worked. |
| Separate transfer | UU completed the file transfer. Download folder permissions and typing backslashes were issues during that workflow. There is no evidence assigning them to LumaDesk. |

## Subsequent UU observations

During the Mac-to-Windows comparison, dragging Explorer, scrolling and switching displays responded, typically with visible changes within a few hundred milliseconds by observation. The UU panel reported a direct UDP LAN path, 1–2 ms network latency, 10–18 ms frame latency, 0% loss, hardware H.265 encode and decode, and DXGI capture. Display 1 followed the 2560 × 1600 host at 150% scaling with 8 Mbps and a 30 fps target. A static moment showed 1 fps. No comparable dynamic FPS trace was recorded. The panel's latency definitions cannot be subtracted from WebRTC RTT.

Explorer displayed `LumaDesk test` with English input. Ctrl+A followed by clearing worked. One Command+A attempt showed no visible selection. Focus and mapping settings are unknown. UU transferred a 135.88 MB installer. Backslash entry was inconsistent. The two-pane transfer UI, queue, pause, cancel, key mapping, screen switching, view mode and performance panel were feature observations. Workloads, versions and background activity differed.

## Task 1 and the display correction

**LumaDesk** created the test folder, four subfolders and a note with the date, resolution and computer name. Line breaks were lost during text entry, so the note used separators on one line. Returning to a desktop showed 4–14 ms RTT and 10–18 fps. A context menu appeared after roughly a second. Switching apps and releasing keys did not bring the window onto that display. The cursor and picture also appeared delayed. Suspected stale click positions were not recorded individually.

**Follow-up** found the same desktop on the external monitor in UU. Switching to the built-in display revealed Explorer, VS Code and all four subfolders. The missing window was on another display. This observation does not establish a capture failure. UU closed and reopened the note created in LumaDesk. Its contents persisted, but an entire save, close and reopen trial through LumaDesk remains outstanding.

**UU comparison** used a separate folder, four romanized subfolder names and copied text. Saving, closing and reopening a new file in the first folder succeeded. This was a different workload. Chinese renaming produced confusing IME candidates for an unknown reason. Perceptible lag was not precisely timed.

## What remains unknown

- A scale divisor of 1.5 could explain the observed dimensions. Only aligned capture, encoder, WebRTC and transport metrics can distinguish causes.
- RTT excludes screen capture, video processing and display scheduling. Record symptoms against each stage. Separate direct trials from nested remote sessions.
- Physical keystrokes, IME commits, explicit text transfer and pasting from the remote clipboard follow different paths. Check mixed case, spaces, Chinese text and a path with backslashes in a blank editor and the same search field. The original mismatch alone cannot identify a cause.
- Matching codes does not grant capture access. macOS manages screen recording and Accessibility independently. Viewing a screen does not require audio input.

Record both builds, scaling, codec, resolution, route and input method before comparing the same host and workload.
