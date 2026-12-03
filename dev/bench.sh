#!/usr/bin/env bash
# The frontend benchmark (dev/bench.mjs) in the Playwright container, on Linux and macOS:
# `npm run bench`. The container has its own node_modules (Linux packages), as in tests/visual/run.sh.
set -euo pipefail
docker run --rm \
  -e HOME=/tmp -v "$PWD":/work -v /work/node_modules -v /work/dist-bench -v marky-visual-npm:/tmp/.npm -w /work \
  mcr.microsoft.com/playwright:v1.65.1-noble \
  bash -euo pipefail -c '
    npm ci --silent --no-audit --no-fund
    npx vite build --config dev/vite.bench.config.ts > /dev/null
    node dev/bench.mjs
  '
