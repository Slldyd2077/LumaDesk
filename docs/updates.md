# Review and update LumaDesk

[简体中文](updates.zh-CN.md) · [Agent installation](../AGENTS.md) · [Checks and limitations](acceptance.md)

## Before installing

Use **Settings → Permissions** to check which application copy is running. On a Mac, Screen Recording and Accessibility are separate. Only the host needs capture permission. Keyboard and mouse control also need Accessibility. Reopen the same application after a permission change. A private address alone cannot prove that local network discovery works. Windows can explicitly test small screen samples and read the active firewall profile count. No image is stored. A blank sample, secure desktop, UAC prompt or elevated window may prevent verification. The app never changes the firewall.

## Review updates in the 0.8 preview

1. On the computer being updated, finish remote work, file transfers and playback. Open **Settings → Updates**. Choose **Preview** or **Stable** and click **Check for updates**. The client contacts GitHub only on request. Without a stable manifest, the stable channel returns no release.
2. Confirm the repository, release, file, size, SHA-256 and signing status. The app compares the repository's pinned manifest with GitHub's [release metadata](https://docs.github.com/en/rest/releases/releases). A match establishes agreement between two records under the same repository account. It cannot establish independent publisher identity.
3. Choose **Download** from a standard current-user install. Received bytes are counted as they are written. After download, LumaDesk reads the file back and checks the declared signature state. Use **Discard download** to remove this staged package. Use **Show package** only for inspection.
4. **Review install…** opens a local prompt. Cancel is the default. An owner must decide separately for each installation. Active access, an unverified package, an unexpected signer or a changed release blocks handoff. On Windows the standard installer still asks for confirmation. Do not disable OS checks. This preview has no Windows publisher signature. The Mac app has an ad hoc signature and no Apple notarization. [Gatekeeper](https://support.apple.com/en-us/102445) or local policy may prevent use.
5. The installer waits for the original process to exit. Open the installed copy manually after the installation finishes. Check the current version and result under **Updates**. A handoff or downloaded file is never a success receipt. Check paired devices, the correct screen identities and local permissions before initiating any session.

The review client handles Windows x64 in the current user's local Programs directory and Apple silicon in the user's Applications directory. It never requests administrator access. Development and other application locations use the [manual process](retest.md). It cannot determine every other application's playback state. Check active work yourself before approving.

## Recovery

For 0.7.1 or earlier, use the installer scripts to upgrade. In-app updates start with 0.8. During an update, `pending-update.json` records a new attempt. The running replacement checks its version, the native receipt and the independent backup fingerprint before promoting that attempt to `last-update.json`. Canceling a later attempt leaves the earlier recovery record intact.

The previous application remains in the hidden transaction directory adjacent to the installed copy. **Review rollback** verifies the recorded application tree and requires a new local confirmation. Device records, OS credentials and user preferences remain in place. Rollback is restricted to the supported data format. It does not restore an old pairing database or undo a revocation.

Mac verification failure triggers a swap back to the original app. On Windows, if a failed wizard changed the program, the helper rechecks the transaction and requests local approval for repair. Both platforms track rollback separately, so owners can retry as long as the original backup still verifies. If normal startup fails, keep the backup. Do not launch an unverified executable. Locate the transaction using the local application data file named `last-update.json`. Match its 32-character identifier to the folder named `.lumadesk-update-<id>`. The saved program is `Previous.app` on macOS and `Previous` on Windows. Close LumaDesk, verify the original build and ask the owner before manually restoring the application to its original path. Never merge program directories. On Windows the existing installation stays in place while the standard wizard opens. A full, verified copy is saved first. For an interrupted transaction, locate the ID in `pending-update.json`. After checking that the signed-in owner trusts the previously verified helper, run the matching local handoff helper in that transaction directory with `--recover`. Check the previous version and digest in the native confirmation. It defaults to No and never starts the restored application. Recovery handles a missing executable, missing resources from the previous version and a replacement missing `app.asar` or `trust.exe`. It refuses to overwrite a different version, a running copy or a replacement whose key files are present but damaged. Keep the backup and use a verified installer for other repairs. A Windows rollback can leave the newer inventory version in system settings. Check the running binary.

The preview has no automatic update service. The [Electron auto-updater](https://www.electronjs.org/docs/latest/api/auto-updater) requires a signed application on macOS. Here the client uses an explicit, user-scoped native handoff, with a separate recovery transaction and no automatic relaunch.

## Verification scope

Run `node --test test/updates.test.cjs`, `node test/update-native.cjs` and `node test/maintenance-ui.cjs`. Native transaction checks use disposable directories. A live source check is opt-in with `LUMA_CHECK_PUBLIC_RELEASE=1 node test/update-sources.cjs`. It downloads and verifies the pinned assets, then deletes its copies without installing or launching them. A real cross-version update, OS trust prompts and rollback on dedicated user machines still need owner review.
