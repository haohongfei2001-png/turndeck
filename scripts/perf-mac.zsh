#!/bin/zsh
# Launch the isolated benchmark as a normal Mac application. A background
# automation host can throttle its entire process tree, including Chromium.
set -eu
[[ "$OSTYPE" = darwin* ]] || { echo "Use npm run perf on other platforms." >&2; exit 1; }
cd "${0:A:h:h}"
# Avoid even launching the app when the fixed benchmark viewport cannot fit.
node -e 'const {macScreens,placement}=require("./tests/test-window.cjs"); placement(macScreens(),{width:1440,height:900},process.env.TD_SCREEN==="primary")'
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
# Pass only the project path, node executable, display choice and optional browser path.
# Do not copy environment variables or use the user's regular profile.
runner="$app/Contents/MacOS/Bench"
{
  print -r -- '#!/bin/zsh'
  printf 'cd %q || exit 1\nnode=%q\nout=%q\n' "$PWD" "$(command -v node)" "$tmp"
  printf 'export TD_HEADFUL=1 CHROMIUM_PATH=%q\n' "${CHROMIUM_PATH:-}"
  [[ "${TD_SCREEN:-}" != primary ]] || print -r -- "export TD_SCREEN=primary"
  cat <<'RUN'
exec > "$out/timing.log" 2>&1
trap 'echo $? > "$out/status"' EXIT
set -e
"$node" tests/performance.cjs
"$node" tests/multiline.cjs
RUN
} > "$runner"
chmod 700 "$runner"
open -g -n -W "$app"
cat "$tmp/timing.log"
[[ -s "$tmp/status" ]] || { echo "Benchmark did not finish." >&2; exit 1; }
exit "$(cat "$tmp/status")"
