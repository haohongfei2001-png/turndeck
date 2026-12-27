#!/bin/zsh
# Open a separate Chrome for Testing profile with this working tree loaded.
set -eu
cd "${0:A:h}"
browsers=("$HOME"/Library/Caches/ms-playwright/chromium-*/chrome-mac-*/Google\ Chrome\ for\ Testing.app(N/om))
if (( ! ${#browsers} )) || [[ ! -f extension/content.js ]]; then
  print -u2 '请在仓库里先运行 npm ci && npm run build && npx playwright install chromium'
  exit 1
fi
profile="$HOME/Library/Application Support/Turndeck/Preview"
mkdir -p -m 700 "$profile"
exec /usr/bin/open -n -a "$browsers[1]" --args \
  --user-data-dir="$profile" --no-first-run --no-default-browser-check \
  --disable-extensions-except="$PWD/extension" --load-extension="$PWD/extension" \
  https://chatgpt.com/
