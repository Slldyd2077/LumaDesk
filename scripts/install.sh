#!/bin/bash
# LumaDesk · user-scoped Apple silicon installer. Leaves all permission decisions to the user.
set -eu
set -o pipefail
umask 077

manifest="$(cd "$(dirname "$0")/.." && pwd -P)/install.json"
package=''
operation=install
update=no
work=''
stage=''
fail() {
  printf '{"status":"error","reason":"%s"}\n' "$1"
  exit 1
}
cleanup() {
  if [ -n "$stage" ] && [ -d "$stage" ]; then /bin/rm -rf -- "$stage"; fi
  if [ -n "$work" ] && [ -d "$work" ]; then /bin/rm -rf -- "$work"; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
while [ "$#" -gt 0 ]; do
  case "$1" in
    --verify-only) operation=verify ;;
    --status) operation=status ;;
    --update) update=yes ;;
    --package) shift; [ "$#" -gt 0 ] && [ -n "$1" ] || fail missing_package; package="$1" ;;
    --help) echo 'Usage: bash scripts/install.sh [--package FILE] [--verify-only | --status | --update]'; exit 0 ;;
    *) fail invalid_argument ;;
  esac
  shift
done

[ "$(/usr/bin/uname -s)" = Darwin ] || fail unsupported_platform
if [ "$(/usr/bin/uname -m)" != arm64 ] && [ "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null || true)" != 1 ]; then
  fail unsupported_platform
fi
[ "$(/usr/bin/sw_vers -productVersion | /usr/bin/cut -d. -f1)" -ge 13 ] || fail unsupported_macos
[ "$(/usr/bin/id -u)" -ne 0 ] || fail run_as_current_user
[ -r "$manifest" ] || fail missing_manifest
read_value() { /usr/bin/plutil -extract "$1" raw "$manifest"; }
repo='Slldyd2077/LumaDesk'
[ "$(read_value repository)" = "$repo" ] && [ "$(read_value schemaVersion)" = 1 ] || fail invalid_manifest
version=$(read_value version)
tag=$(read_value release)
file=$(read_value platforms.macos_arm64.file)
sha=$(read_value platforms.macos_arm64.sha256)
size=$(read_value platforms.macos_arm64.size)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-preview\.[0-9]+$ ]] || fail invalid_manifest
[[ "$tag" = "v$version-preview."* && "$file" = "LumaDesk-macOS-arm64-$version.zip" && "$sha" =~ ^[a-f0-9]{64}$ && "$size" =~ ^[0-9]+$ ]] || fail invalid_manifest

app_dir="$HOME/Applications"
app="$app_dir/LumaDesk.app"
app_version() {
  /usr/bin/plutil -extract CFBundleShortVersionString raw "$1/Contents/Info.plist"
}
valid() {
  [ ! -L "$1" ] && [ -x "$1/Contents/MacOS/LumaDesk" ] &&
  { [ -x "$1/Contents/Resources/app/native/bin/input" ] ||
    { [ -f "$1/Contents/Resources/app.asar" ] &&
      [ -x "$1/Contents/Resources/app.asar.unpacked/native/bin/input" ] &&
      [ -x "$1/Contents/Resources/app.asar.unpacked/native/bin/trust" ]; }; } &&
  [ "$(/usr/bin/plutil -extract CFBundleIdentifier raw "$1/Contents/Info.plist")" = io.github.slldyd2077.lumadesk ] &&
  /usr/bin/codesign --verify --deep --strict "$1"
}
report() {
  printf '{"status":"%s","version":"%s","platform":"macos_arm64","launched":false}\n' "$1" "$version"
}
require_stopped() {
  local pids pid running
  # A separate copy may be running under another installation path.
  # Never replace an active executable, including aliases or hard links.
  pids=$(/usr/bin/pgrep -x LumaDesk) || { [ "$?" -eq 1 ] || fail close_app; }
  for pid in $pids; do
    running=$(/bin/ps -ww -p "$pid" -o comm=) || fail close_app
    [[ "$running" = /* && -f "$running" ]] || fail close_app
    if [[ "$running" -ef "$app/Contents/MacOS/LumaDesk" ]]; then fail close_app; fi
  done
  return 0
}
previous=''
if [ "$operation" != verify ]; then
  if [ ! -e "$app" ] && [ -e /Applications/LumaDesk.app ]; then app=/Applications/LumaDesk.app; fi
  if [ -e "$app" ] || [ -L "$app" ]; then
    valid "$app" || fail invalid_existing_install
    previous=$(app_version "$app")
    if [ "$previous" = "$version" ]; then report already_installed; exit 0; fi
    [ "$operation" = install ] && [ "$update" = yes ] || fail different_version
    [ "$app" = "$app_dir/LumaDesk.app" ] || fail system_install
    [[ "$previous" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail invalid_existing_install
    /usr/bin/awk -v o="$previous" -v n="$version" 'BEGIN { split(o,a,"[.]"); split(n,b,"[.]"); for (i=1;i<=3;i++) if (+a[i]!=+b[i]) exit !(+a[i]<+b[i]); exit 1 }' || fail downgrade
    require_stopped
  elif [ "$operation" = status ]; then fail not_installed
  fi
fi
work=$(/usr/bin/mktemp -d -t lumadesk-install)
archive="$work/$file"
if [ -n "$package" ]; then
  [ -f "$package" ] || fail missing_package
  /bin/cp "$package" "$archive" || fail package_read_failed
else
  /usr/bin/curl -q --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --retry 2 --output "$archive" "https://github.com/$repo/releases/download/$tag/$file" || fail release_unavailable
fi
[ "$(/usr/bin/stat -f %z "$archive")" = "$size" ] || fail size_mismatch
[ "$(/usr/bin/shasum -a 256 "$archive" | /usr/bin/awk '{print $1}')" = "$sha" ] || fail digest_mismatch
if [ "$operation" = verify ]; then report verified; exit 0; fi

/bin/mkdir -p "$app_dir"
[ -d "$app_dir" ] && [ ! -L "$app_dir" ] || fail invalid_destination
stage=$(/usr/bin/mktemp -d "$app_dir/.lumadesk.XXXXXXXX")
/usr/bin/ditto -x -k "$archive" "$stage" || fail extraction_failed
bundle="$stage/LumaDesk-darwin-arm64/LumaDesk.app"
valid "$bundle" && [ "$(app_version "$bundle")" = "$version" ] || fail invalid_bundle
if [ -n "$previous" ]; then
  backup="$app_dir/LumaDesk-$previous.backup"
  [ ! -e "$backup" ] && [ ! -L "$backup" ] || fail existing_backup
  require_stopped
  /bin/mv "$app" "$backup" || fail backup_failed
fi
if [ -e "$app" ] || [ -L "$app" ] || ! /bin/mv -n "$bundle" "$app" || [ -e "$bundle" ]; then
  if [ -n "$previous" ] && [ ! -e "$app" ] && [ ! -L "$app" ]; then /bin/mv "$backup" "$app"; fi
  fail installation_failed
fi
valid "$app" && [ "$(app_version "$app")" = "$version" ] || fail verification_failed
report installed
