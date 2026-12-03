#!/usr/bin/env bash
# Cold start and memory of the release app. Linux only.
# Build first: `npx tauri build --no-bundle`. No other Marky may run: the app is single-instance.
# At the end, dev/bench-report.mjs prints the medians with their limits. CI runs this on main under
# xvfb (.github/workflows/ci.yml).
# A separate XDG_DATA_HOME makes sure that no saved session opens.
set -euo pipefail
BIN=${BIN:-src-tauri/target/release/marky}
WORK=$(mktemp -d)
export XDG_DATA_HOME=$WORK/data MARKY_BENCH=1
for i in $(seq 1 10); do cp dev/sample.md "$WORK/file$i.md"; done

# Starts the app with the files. Sets APP to its process ID, and MS to the time until the files
# are open and painted. Not in a subshell: then APP would be lost.
start() {
  : > "$WORK/log"
  "$BIN" "$@" > /dev/null 2> "$WORK/log" &
  APP=$!
  for _ in $(seq 1 400); do
    grep -q 'marky-bench files-open' "$WORK/log" && break
    sleep 0.05
  done
  MS=$(awk '/marky-bench files-open/ {print $3}' "$WORK/log")
}

mark() {
  awk -v label="$1" '$2 == label {print $3}' "$WORK/log"
}

stop() {
  kill "$APP" 2> /dev/null || true
  wait "$APP" 2> /dev/null || true
}

tree() {
  echo "$1"
  for child in $(pgrep -P "$1"); do tree "$child"; done
}

# Proportional set size of the app and all its processes (WebKit web and network processes).
pss_mb() {
  local total=0
  for pid in $(tree "$1"); do
    total=$((total + $(awk '/^Pss:/ {print $2}' "/proc/$pid/smaps_rollup" 2> /dev/null || echo 0)))
  done
  echo $((total / 1024))
}

echo "Cold start to the painted document (ms), 5 starts. Also: page script start, editor ready:"
STARTS=()
for _ in 1 2 3 4 5; do
  start "$WORK/file1.md"
  stop
  # A start that did not open the file in 20 s is a broken measurement, not a slow one.
  if [ -z "$MS" ]; then
    echo "The app did not open the file in 20 s. The log:" >&2
    cat "$WORK/log" >&2
    exit 1
  fi
  echo "$MS  (script $(mark script), editor $(mark editor), opened before paint $(mark opened))"
  STARTS+=("$MS")
done

echo "Memory with 1 tab (MB PSS):"
start "$WORK/file1.md"
sleep 3
ONE=$(pss_mb "$APP")
echo "$ONE"
stop

echo "Memory with 10 tabs (MB PSS):"
start "$WORK"/file*.md
sleep 3
TEN=$(pss_mb "$APP")
echo "$TEN"
for pid in $(tree "$APP"); do
  echo "  $(awk '/^Pss:/ {print int($2 / 1024)}' "/proc/$pid/smaps_rollup" 2> /dev/null) MB  $(tr '\0' ' ' < "/proc/$pid/cmdline" | cut -c1-60)"
done
stop
rm -rf "$WORK"

MEDIAN=$(printf '%s\n' "${STARTS[@]}" | sort -n | sed -n 3p)
node dev/bench-report.mjs "App (Linux release build)" \
  "{\"coldStartMs\": $MEDIAN, \"memory1TabMb\": $ONE, \"memory10TabsMb\": $TEN}"
