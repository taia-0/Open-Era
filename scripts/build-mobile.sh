#!/usr/bin/env bash
set -euo pipefail
project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"
install_on_phone=false
reuse_riv=false
for option in "$@"; do
  case "$option" in
    --install) install_on_phone=true ;;
    --reuse-riv) reuse_riv=true ;;
    *) printf 'Unknown option: %s\n' "$option" >&2; exit 2 ;;
  esac
done
if ! "$reuse_riv"; then
  rive app --verify
  rive inspect app --summary
  rive app --publish --rev=app/build/open-era.rev
  cp app/build/open-era.riv android/app/src/main/res/raw/open_era.riv
fi
if [ ! -f android/local.properties ] && [ -z "${ANDROID_HOME:-}" ] && [ -d "$HOME/Library/Android/sdk" ]; then
  printf 'sdk.dir=%s\n' "$HOME/Library/Android/sdk" > android/local.properties
fi
android/gradlew -p android assembleDebug
if "$install_on_phone"; then
  adb install -r android/app/build/outputs/apk/debug/app-debug.apk
  adb reverse tcp:4318 tcp:4318
  adb shell am force-stop com.studioveldkaap.openera
  adb shell am start -W -n com.studioveldkaap.openera/.MainActivity
fi
