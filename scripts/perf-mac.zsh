#!/bin/zsh
# Launch the isolated benchmark as a normal Mac application. A background
# automation host can throttle its entire process tree, including Chromium.
set -eu
[[ "$OSTYPE" = darwin* ]] || { echo "Use npm run perf on other platforms." >&2; exit 1; }
cd "${0:A:h:h}"
# Offline verification runs the ordinary runner without a visible window.
# Only the on-screen benchmark needs a display of the specified size.
if [[ "${1:-}" = --verify ]]; then
  shift
  (( $# == 1 || $# == 2 )) || { echo 'Expected previous extension and optional visual baseline.' >&2; exit 1; }
else
  set --
  node -e 'const {macScreens,placement}=require("./tests/test-window.cjs"); placement(macScreens(),{width:1440,height:900},process.env.TD_SCREEN==="primary")'
fi
tmp=$(mktemp -d "${TMPDIR:-/tmp}/turndeck-perf.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
app="$tmp/TurndeckBench.app"
mkdir -p "$app/Contents/MacOS"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Bench</string>
<key>CFBundleIdentifier</key><string>local.turndeck.benchmark</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
# Pass only the project path, node executable, browser, display choice and read-only baselines.
# Do not copy environment variables or use the user's regular profile.
runner="$app/Contents/MacOS/Bench"
{
  print -r -- '#!/bin/zsh'
  printf 'cd %q || exit 1\nnode=%q\nout=%q\n' "$PWD" "$(command -v node)" "$tmp"
  printf 'export CHROMIUM_PATH=%q\n' "${CHROMIUM_PATH:-}"
  cat <<'RUN'
exec > "$out/timing.log" 2>&1
trap 'echo $? > "$out/status"' EXIT
set -e
export PATH="${node:h}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
RUN
  if (( $# )); then
    print -r -- 'export TD_HEADFUL=0 TD_VISIBLE=0'
    printf '"$node" scripts/verify.cjs'
    printf ' %q' "$@"
    printf '\n'
  else
    print -r -- 'export TD_HEADFUL=1'
    [[ "${TD_SCREEN:-}" != primary ]] || print -r -- "export TD_SCREEN=primary"
    print -r -- '"$node" tests/performance.cjs'
    print -r -- '"$node" tests/multiline.cjs'
  fi
} > "$runner"
chmod 700 "$runner"
if (( $# )); then print -r -- "Verification in progress · $tmp/timing.log"; fi
open -g -n -W "$app"
cat "$tmp/timing.log"
[[ -s "$tmp/status" ]] || { echo "Benchmark did not finish." >&2; exit 1; }
exit "$(cat "$tmp/status")"
