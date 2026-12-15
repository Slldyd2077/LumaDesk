# LumaDesk desktop design system

[简体中文](design.zh-CN.md) · [Feature scope](features.md) · [Agent file transfer](agent-files.md)

The window should answer four questions immediately. Which device is selected? What is allowed? What actually happened? How do I stop it? One remote target can receive input at a time. The offline review lab shares the visual foundations and retains its independent consent model.

## Research and decisions

These observations come from published screenshots, manuals and design articles. Proportions are visual estimates, dependent on the version and viewport. No reference product assets ship with LumaDesk.

| Reference | Observation | Application |
| --- | --- | --- |
| [Panic Transmit](https://help.panic.com/transmit/transmit5/getting-started/) · [Transfers](https://help.panic.com/transmit/transmit5/transfers/) | Two near-equal browsers have separate paths, columns and activity. | Equal panes with a separate queue that keeps file targets stationary. |
| [ForkLift](https://www.binarynights.com/manual) | The two center panes fill roughly three fifths of the illustrated window. A short line, path and status show the active side. | Give the file browsers the available width. Keep both destinations visible. |
| [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) | Navigation, headers and list rows align across adjacent surfaces with subtle changes in value. | Anchor status, task identity and tools to separate toolbar regions. |
| [Raycast](https://manual.raycast.com/action-panel) · [File search](https://manual.raycast.com/file-search) | Search leads to aligned results. Commands and their key equivalents are adjacent. Escape restores context. | Shortcuts are discoverable. Dismissal stays local. |
| [Finder](https://support.apple.com/guide/mac-help/organize-your-files-in-the-finder-mchle9f0a1b2/mac) | The location rail occupies about one sixth of the example. Toolbar and selection preserve the current folder. | Separate filename, parent path and aligned numeric metadata. |
| [Craft](https://www.craft.do/it/blog/craft-update-3-3-7) | A narrow navigation area supports a wider canvas. Heading and view actions share an axis. | Separate hosting from joining and keep consent context beside scope selection. |
| [Arc](https://start.arc.net/master-multitasking) · [Desktop example](https://www.tomsguide.com/opinion/i-almost-ditched-chrome-for-the-arc-web-browser-heres-why) | Split views and temporary previews retain the previous place. | Give each display a stable slot and preserve context across switches. |
| [LocalSend](https://localsend.org/) · [Source](https://github.com/localsend/localsend) | Per-file progress, destination and overall state are visible together. | Track received bytes and each result separately. Confirm a save only on a matching digest and receipt. |

## Foundations

[tokens.css](../ui/tokens.css) defines a 4 px spacing scale, native typography and semantic roles. Prefer system UI and PingFang on macOS and Segoe UI Variable Text with Microsoft YaHei UI on Windows. Titles use 20–24 px, sections 14–16 px, body and filenames 13–14 px, metadata 12–13 px. Use tabular numerals.

[components.js](../ui/components.js) renders original 24-unit SVG paths at 16, 18, 20 or 24 px with 1.65-unit strokes. The actionable element owns its tooltip and accessible name. Never inject untrusted markup. [controls.css](../ui/controls.css) owns controls, focus, typography and state. Radii range from 6 px for keycaps through 8–10 px for controls, 12 px for panels and 18 px for dialogs. Standard hit areas are 32, 36 and 40 px. Keep compact controls keyboard accessible.

[style.css](../ui/style.css) is the import map. Give each workspace one owner. Consolidate conflicting rules within that module. Use graphite and pale cool gray for surfaces, deep blue for commitments, ice blue for selection, green for success, amber for waiting and red for risk. Pair color with text or a shape. Keep short hover transitions, release dialogs from layout immediately, honor reduced motion and avoid animating video, click coordinates or live row height.

## Feature review

1. **Composition** · Review the complete screen, hierarchy, timing and rhythm. Integrate with an existing action where possible. Test long names, dense results, Chinese and English and both themes.
2. **Interaction** · Check default, hover, pressed, selected, focused, disabled, loading, empty, failure, partial completion, success and insufficient permission. Record transitions and verify Tab, Shift+Tab, Escape, return focus, drafts and scroll position.
3. **Agent operation** · Use accessible names and keyboard navigation. Preserve IDs, data hooks and shortcuts. Verify distinct names, absence of click-through, stable hit areas and truthful completion. Preserve the release and first-picture gates on target changes.
4. **Cost** · Compare the same workload in alternating order. Measure renderer task time, layout, style, frame gaps and memory separately from network, codec and subjective latency.
5. **After implementation** · Repeat the screen-level review for each major feature. Record real outcomes, OS, scale factors, sizes, failures and outstanding cases. Use synthetic content only. Keep live invitations, desktop captures and recordings out of source control.

## Reproduce the checks

Use a separate checkout. Run `npm ci`, `npm run build:native` and `npx --no-install playwright install --only-shell chromium`. For a paired comparison, export 0.3.3 from `78c5326` into `dist/ui-before` as in the [desktop workflow](../.github/workflows/desktop.yml) before running `npm test`. This also checks every legacy UI hook.

| Command | Coverage |
| --- | --- |
| `npm run test:ui` and `npm run test:layout` | Chinese and English, light and dark, scaled and compact windows, focus, consent and diagnostics. Test both control and view-only sessions on either side of every toolbar breakpoint. |
| `npm run test:native-scale` | Isolated Electron profiles, display identification and the local stop control. After `npm run package`, append `-- --packaged` to check the packaged app without installing it. |
| `npm run test:agent-files` and `npm run test:file-walkthrough` | Two real WebRTC endpoints with temporary folders. Check both directions, pause, conflicts, receipts and row stability. |
| `npm run test:ui-performance` | Set `LUMA_BEFORE=dist/ui-before` to alternate renderers and compare task duration, layout, heap after garbage collection and update cost. |
| `npm run test:ui-video` | Run the same synthetic 1080p scrolling desktop in baseline, candidate, candidate, baseline order. Read presented frames, effective resolution and marker feedback together. |

For a local recording, set `LUMA_DESIGN_OUTPUT` and `LUMA_WALKTHROUGH=1`. Use `LUMA_FILES_OUTPUT` for the file exercise. Trim the temporary invitation and handshake before sharing a file recording. Hosted checks retain metrics and a small allowlist of synthetic stills created on the runner. Capture rate, presented video rate and network RTT measure different things. Record physical device trials separately.
