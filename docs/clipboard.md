# Clipboard exchange

[简体中文](clipboard.zh-CN.md) · [Privacy](privacy.md) · [My devices](device-trust.md)

In the 0.7 review client, a clipboard transfer changes the clipboard only. To type directly into a focused app, choose **Send text** or **Send path** instead. Neither clipboard action sends Enter or triggers a paste.

1. On the host, choose a clipboard direction during temporary approval or device pairing. Directions are relative to the current computer. **Off** is the default. A keyboard or file grant does not include clipboard access.
2. On the viewer, open **Text → Clipboard**, or **Clipboard** in view-only mode. Check the computer and display, then choose a compatible direction. Choose text or an image and select **Send once** or **Receive once**.
3. With manual access, the host's sharing strip offers **Share once** and **Decline** for each read. Remote input is suspended before the local decision. The request expires after 14 seconds. Closing the pending request cancels future work. A write already accepted by the system cannot be recalled. Incoming writes can replace the clipboard if the receiving direction is enabled.
4. The separate repeated-access option lets the other computer request copies without local confirmation and opt into ongoing synchronization. Keep it off on sensitive systems. Both sides must enable sync. Only subsequent changes are synchronized. Switching targets, interruption or returning to local controls stops sync. Check the strip for activity or **Turn off clipboard** for the rest of this call.

Text is limited to 1 MiB UTF-8 and PNG to 8 MiB, 6144 pixels per side and 12 megapixels. Large or unsupported content is rejected. Delivery requires a digest and local readback. The target application's paste result needs separate verification. Independent agent connections have no clipboard grant.

Clipboard managers and cloud history may retain copies. The client checks known exclusion markers and common secret patterns, but some applications and unmarked data cannot be identified. Do not share sensitive information. No clipboard content is included in the diagnostic export. Automated coverage uses synthetic data and in-memory clipboard providers. The native exclusion markers and cross-platform application behavior still need verification on dedicated hardware.
