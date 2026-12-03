#!/usr/bin/env bash
# Fails when the frontend build is larger than the limit (issue 15).
# Build first: `npm run build`. Most of dist/ loads only when a document needs it, so the limit
# is for the download size, not for the start.
set -euo pipefail
LIMIT_MB=12
BYTES=$(du -sb dist | cut -f1)
LIMIT=$((LIMIT_MB * 1024 * 1024))
echo "dist/ is $((BYTES / 1024)) KB, the limit is $((LIMIT / 1024)) KB"

# The files that the window loads at the start: the scripts and the styles of index.html. A
# larger size gives a slower start. It only reports: dev/bench-report.mjs gives a warning.
START=0
for file in $(grep -oE '(src|href)="/assets/[^"]+\.(js|css)"' dist/index.html | sed -E 's/^(src|href)="\/(.*)"$/\2/'); do
  START=$((START + $(wc -c < "dist/$file")))
done
node dev/bench-report.mjs "Size" "{\"startFilesKb\": $((START / 1024))}"
if [ "$BYTES" -gt "$LIMIT" ]; then
  echo "The build is larger than $LIMIT_MB MB. The largest files:"
  ls -S -s -k dist/assets | head -11 || true
  exit 1
fi
