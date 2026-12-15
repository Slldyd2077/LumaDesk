# Measuring remote desktop control

[简体中文](comparison.zh-CN.md) · [Offline test page](probe.html) · [Empty CSV](trial.csv) · [Analyzer](../scripts/benchmark.cjs)

**Status · [Initial field observations](field-note.md) are available. Matched trials are pending.** This protocol compares LumaDesk, NetEase UU Remote and direct local operation. It measures the time to see a remote click take effect and whether a person or a computer-use agent can finish a task correctly.

## First check on two computers

1. Use two consenting test accounts on clean, non-sensitive desktops. Install the exact Windows package under test, record its SHA-256 and verify the version after relaunch. Record any installer or OS warning. Repeat on Mac. Stop if either owner cannot independently end the session.
2. On the controlled computer (host), open the downloaded [probe.html](probe.html) locally at 100% browser zoom. It makes no network requests. After approving the connection, bring the test page to the front. Keep the same display, browser, mouse and scale across products.
3. From the controlling computer (viewer), click A, E and I once each. Check for `3  AEI` and enter the six characters shown next to **Code** into **Answer**. Check the actual host screen. A stray click outside the input is marked ×. Reload locally to reset the counter and randomize the code.
4. Repeat after resizing the viewer and in full screen. Switch roles and repeat. Run the same checks through UU. Test Windows at 100%, 125% and 150% scaling and a Mac Retina display. Check whether either endpoint's toolbar intercepts the top-center target B. [Capture exclusion varies by OS](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows), so verify the hit on the host.

### Skydive trial

[OpenAI's announcement](https://openai.com/index/meet-skydive/) and [Mac guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) describe a Mac app that acts on visible content. On 2026-12-15 the announcement listed Windows support as forthcoming. These sources document no direct integration API. Test the visible Mac viewer controlling Windows. Keep its content unobstructed and move the Skydive panel aside. Record the ChatGPT version, model speed and action speed. Use the same typed request in both products.

> Stay inside the remote test page. Click A, E and I once each, in that order. Read the six characters beside Code and type them into Answer. Stop without submitting anything.

Count a pass only if the host shows exactly three correct hits and the exact answer within 60 seconds without correction or local activity outside the viewer. Watch throughout. Use Skydive **Stop** and the host's own disconnect control separately. If the account lacks Skydive, record the test as unrun. Synthetic clicks cannot establish compatibility.

## Paired trials

Record both OS builds, GPU, CPU, display resolution and refresh rate, scaling, keyboard layout, actual client versions, account tier, power mode, codec and hardware acceleration where observable. Save settings, session timestamps, camera frame rate, observed RTT, packet loss and available bandwidth with the run IDs. Keep all invitations, addresses, desktop content and account identifiers out of published evidence.

- Use the same pair of computers in both directions. Start with a wired LAN, then two separate internet connections. Log the observed path per client. Keep unknown routes separate. A failed connection counts as a failed join.
- First match resolution, frame cap and quality as closely as possible. Run each product's best available configuration separately. State any unavoidable mismatch. Use each host locally with the same mouse and display settings as a reference for the gap from local control.
- Predeclare settings and run order. Alternate LumaDesk and UU in A–B–B–A order, repeating the sequence twice with fresh connections. After a 30-second warm-up per connection, collect 30 click attempts and five attempts of each other applicable task per session. Report smaller samples as exploratory. Keep failed attempts in the results.

| Task | What constitutes one pass |
| --- | --- |
| `join` | First usable picture and correct E click within 30 seconds of the final approval. Log setup time separately. A connection failure before approval also counts. |
| `click` | With the pointer already centered on E, one press produces exactly one E and a visible change within 2,000 ms. Space attempts by at least three seconds. |
| `grid` | From a reset page, click A through I in order. Verify `9  ABCDEFGHI` and no local activation. |
| `edit` | In an empty plain-text document, enter `A中文🙂Z`, drag-select the middle three characters, replace them with `x`, then undo. Verify `AxZ` and the restored text on the host. Record IME and explicit text transfer separately. |
| `agent` | Complete the Skydive trial above. Record the elapsed time and corrections separately. |
| `stop` | In a disposable document, hold Shift or begin dragging and switch focus. Verify that no input stays held. End the session on the host and verify that further viewer input has no effect. Repeat with a network interruption. Record the recovery time. |

Test denial separately. The viewer must receive no protected content or input control before approval. Record a stuck key, unintended input or inability to stop as a release blocker regardless of speed. On Windows, [SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput) respects process integrity levels. Use ordinary apps and leave secure desktop prompts to the local owner. On Mac, check [Screen Recording](https://support.apple.com/guide/mac-help/control-access-screen-system-audio-recording-mchld6aa7d23/mac) and [Accessibility](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac) independently.

## Timing and analysis

Film a click indicator synchronized with the mouse switch and the viewer's counter together at 240 fps or higher. Use the first frame with the indicator lit and the first frame where the counter background changes for the correct hit. Compute `click_ms = 1000 × (change_frame − press_frame) / camera_fps`. At 240 fps, one frame spans 4.17 ms. Preserve original frame numbers and the camera's actual capture rate. A local cursor animation or a network ping cannot establish this interval. If the indicator is unavailable, run functional tasks only.

Copy [trial.csv](trial.csv) to a private file. Keep the header unchanged. Use UTF-8, one attempt per row, no quotes or embedded commas. Labels start with a letter or digit, use ASCII letters, digits, period, plus, dash or underscore, and are at most 80 characters long.

| Columns | Values |
| --- | --- |
| `run`, `trial` | Unique run ID per session, condition and task. Number trials consecutively from 1 within that run. |
| `product`, `viewer_version`, `host_version` | `LumaDesk`, `UU` or `local`. Record both installed versions. Use the browser version twice for the local probe. |
| `viewer_os`, `host_os` | `windows` or `macos` in viewer-to-host order. |
| `network`, `route`, `profile` | Stable network ID, `direct` / `relay` / `unknown`, and a settings ID. Use `local` for both network and route for local tests. Give different devices, scales, tiers or methods distinct profile IDs. |
| `operator`, `task`, `result` | `human` or `skydive`, a task from the table above, and `pass` or `fail`. |
| `click_ms` | Positive decimal up to 2000 for successful `click` trials only. Leave empty otherwise, retaining the last comma. |

Run from the repository root with Node.js.

```sh
node scripts/benchmark.cjs /path/to/private-trials.csv
```

The JSON groups attempts by all columns from `product` through `task`. Success rate includes failures. Successful click times are pooled within each group and sorted numerically. For percentile p, take the one-based rank `ceil(p × n / 100)`. A null percentile means no valid timings. Check run counts against the planned schedule, including missing final trials or whole sessions.

Report P50, P95, success counts, failures and the local baseline together. Inspect drops, frozen frames and text readability during scrolling. Claim a latency advantage only for matched conditions where P95 improves consistently across paired runs beyond measurement uncertainty without lower task success or legibility. Report the exact direction and conditions. Unmatched paths can describe real usage but cannot isolate transport performance.

## What informed the tests

- [LumaDesk's WebRTC client](../ui/client.js) requests up to 60 fps capture, prefers smooth VP8 for Mac detail up to 2560 × 1600, and requests up to 30 fps at 12 Mbps for detail, 48 fps at 16 Mbps for active gestures or 60 fps at 18 Mbps for motion. Custom limits and feedback can change these ceilings. Negotiation and encoder support affect the result. Record the actual codec, delivered resolution and frame rate during motion. The displayed RTT measures the network path.
- [NetEase UU](https://uuyc.163.com/) advertises up to 4K and 144 fps. Its [color FAQ](https://uuyc.163.com/help/20241216/40221_1200122.html) lists hardware and OS restrictions for 4:4:4. Check the actual [tier](https://uuyc.163.com/blog/20261130-wqsdw.html), [Mac permissions](https://uuyc.163.com/help/macos.html) and [route conditions](https://uuyc.163.com/help/global-latency.html). Marketing ceilings provide no measured click latency or evidence about proprietary transport internals.
- [Moonlight input](https://github.com/moonlight-stream/moonlight-common-c/blob/bf0fe07b3df9b1250c9627bbebe18c30c7b5118b/src/InputStream.c#L713-L807) combines pending motion and ends the batch on a button event. Its [video pacer](https://github.com/moonlight-stream/moonlight-qt/blob/127e1d24eafaa192054fe326f1a5211cb0e5c19d/app/streaming/video/ffmpeg-renderers/pacer/pacer.cpp#L236-L277) drops older frames as queues build. This motivates checking drag endpoints and visible response under load.
- [noVNC keyboard handling](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/input/keyboard.js#L256-L291) releases held keys on focus loss. Its [controls](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/app/ui.js#L1817-L1861) restore screen focus after virtual keys and hide input actions in view-only mode. Check these transitions whenever the viewer UI changes.
