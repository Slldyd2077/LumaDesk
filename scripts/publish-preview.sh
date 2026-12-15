#!/usr/bin/env bash
# Run only from the trusted publish job, never from an artifact or pull request.
set -euo pipefail
[[ "${GITHUB_REPOSITORY:-}" == Slldyd2077/LumaDesk && "${GITHUB_REF:-}" == refs/heads/main ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
check_tip() {
  [[ "$(git ls-remote origin refs/heads/main | cut -f1)" == "$GITHUB_SHA" ]] ||
    { echo 'main advanced. Leave the new revision to its own checks.' >&2; exit 1; }
}
check_tip
node scripts/release.cjs prepare dist
cmp install.json dist/install.json
cmp docs/probe.html dist/probe.html
cmp docs/trial.csv dist/trial.csv
node --test test/distribution.test.cjs test/release.test.cjs
tag=$(node -p 'require("./install.json").release')
mac=$(node -p 'require("./install.json").platforms.macos_arm64.file')
files=(LumaDesk-Setup-x64.exe "$mac" SHA256SUMS-macOS.txt SHA256SUMS-Windows.txt install.json probe.html trial.csv)
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add install.json README.md README.zh-CN.md
git commit -m "Point both download pages and agents at $tag"
git tag "$tag"
check_tip
git push origin "refs/tags/$tag"
notes="$RUNNER_TEMP/preview.md"
cat > "$notes" <<NOTES
**Windows x64** · LumaDesk-Setup-x64.exe
**Mac (Apple silicon)** · $mac

预览版。Windows 安装包未签名，Mac 为临时签名且未经公证。请核对 SHA-256，保留系统安全设置。安装不授予远程访问权限。
Preview. Windows is unsigned. macOS is ad hoc signed and not notarized. Verify SHA-256 and keep system protections enabled. Installation grants no remote access.

[中文安装与回退](https://github.com/$GITHUB_REPOSITORY/blob/$tag/docs/retest.zh-CN.md) · [Install & rollback](https://github.com/$GITHUB_REPOSITORY/blob/$tag/docs/retest.md) · [Agent](https://github.com/$GITHUB_REPOSITORY/blob/$tag/AGENTS.md)

[Changes / 改动](https://github.com/$GITHUB_REPOSITORY/compare/$(git show HEAD^:install.json | node -p 'JSON.parse(require("fs").readFileSync(0)).release')...$tag) · [CI](https://github.com/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID)
NOTES
if [[ -f "docs/releases/$tag.md" ]]; then
  printf '\n' >> "$notes"
  cat "docs/releases/$tag.md" >> "$notes"
fi
(
  cd dist
  gh release create "$tag" --draft --prerelease --verify-tag --title "LumaDesk $tag" --notes-file "$notes" "${files[@]}"
  gh release download "$tag" --dir "$RUNNER_TEMP/staged"
  for f in "${files[@]}"; do cmp "$f" "$RUNNER_TEMP/staged/$f"; done
)
check_tip
gh release edit "$tag" --draft=false --prerelease
# Avoid pointing main at a broken public download. Allow CDN propagation.
for attempt in 1 2 3; do
  if node scripts/release.cjs audit "$RUNNER_TEMP/public"; then
    check_tip
    git push origin HEAD:refs/heads/main
    exit 0
  fi
  sleep 20
done
echo "::error::Public verification failed for $tag. main still points to the previous preview."
exit 1
