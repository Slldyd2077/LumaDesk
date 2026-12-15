# 0.3.2 review, update and rollback

[简体中文](retest.zh-CN.md) · [Field observations](field-note.md) · [Matched trials](comparison.md)

## Review first

The Windows installer is unsigned. The Mac build is ad hoc signed and has not been notarized. Matching hashes confirm the candidate bytes, not publisher identity. Let the owner decide each installation, unknown-source launch and permission prompt. Keep system protections in place.

1. Save work and drafts, note both versions, retain the previous packages, and disconnect after completing or canceling transfers. Test one remote tool at a time.
2. Copy the x64 installer and Windows checksum file to a writable location chosen by the Windows owner. Use an authorized transfer channel or USB. On Apple silicon, obtain the 0.3.2 ZIP and Mac checksum file. Check both against the same trusted release record before proceeding.

**Windows PowerShell**

```powershell
(Get-FileHash -Algorithm SHA256 -LiteralPath .\LumaDesk-Setup-x64.exe).Hash
Get-Content -LiteralPath .\SHA256SUMS-Windows.txt
```

**macOS Terminal**

```sh
shasum -a 256 -c SHA256SUMS-macOS.txt
```

3. Stop on any mismatch. With the owner's approval, quit the old client normally. On Windows install for the current user. On Mac retain a rollback copy and move the extracted application into the user's Applications directory.
4. Check Windows file properties or Mac Get Info. Confirm both clients report 0.3.2 in Connection diagnostics. Older versions may lack capabilities.
5. To roll back, save work, disconnect and quit. Uninstall the Windows preview through its registered uninstaller, then use the known-good previous installer. On Mac restore the saved app. Preserve user data. Pair again after rollback.

## Connect and request another session

A host can create a five-minute invitation on a LAN, or use Public PeerJS or a private server. Restricted networks may need temporary TURN credentials. Compare codes over an independent channel. The host owner chooses the displays and grants view-only or control access. On a Mac host, screen recording and Accessibility are separate permissions. Reopen the app if macOS requires it, then create a new invitation. No audio or camera access is needed.

The host may opt into one new request for five minutes after the viewer disconnects. The default is off. Use **Recent computers → Request again**. Compare a fresh code and approve displays, input and any folder access again. Stop waiting, lock, quit or let the request expire to revoke it. No permanent pairing or unattended login is enabled.

Emergency stop is Ctrl + Alt + Shift + D on Windows and ⌘ + ⌥ + ⇧ + D on Mac. The host can also stop from the floating strip.

## Device checklist

| Task | Check |
| --- | --- |
| Identify displays | Use Identify displays on the host. Compare names, dimensions and scaling with the shared previews. Do not assume the numbers match another remote tool. An excluded screen must have no preview. |
| Switch targets | Use the preview strip or press F6 then a number or arrow. Check the task, computer and display. F6 alone pauses all remote input until Resume. |
| Find a window | Place Explorer and an editor on separate monitors. Minimize, restore and return from another app. Inspect the selected display and foreground category. Request a fresh frame if needed. Click the intended window before typing. |
| Cursor | On probe.html, move rapidly to A, E and I and click each once. Expect 3 AEI. Check right-click menu timing separately. |
| Text | In a browser search field, compare physical keys, literal characters and Send text with `LumaDesk test`. Check case, spaces, a Unicode path and backslashes. Compose locally before sending. Remote paste uses the remote clipboard. |
| Task 1 | In a fresh directory, create four subfolders. In a multiline editor write the date, resolution and computer name on separate lines. First verify that Shift+Enter means newline. Save, close and reopen through LumaDesk alone, and compare the three lines. Keep the original trial intact. |
| Files | First authorize search only. Check duplicate paths and reveal without opening. In a separate session enable two-way transfer explicitly. Pause, resume, cancel, test conflicts and verify SHA-256 at both ends. |
| Revocation | Disconnect, reconnect in view-only mode and confirm there is no file access or input. Old invitations and grants must not work. |

## Evidence

Open the upper-left connection status. This pauses remote input. Close and choose Resume. Match resolution, scale, network and a target of 30 fps at 8 Mbps. Measure idle, list scrolling, window dragging and display switching separately for 15 seconds each. Save the diagnostic report and note the time and screen of any stall before changing targets.

The last 120 samples are available. Absent values are unknown. The stages overlap, and the next presented frame may not show the effect of an input. A native receipt confirms posting, not an application result. An idle rate is not an active rate. Disconnect fully before repeating the same workload in UU.
