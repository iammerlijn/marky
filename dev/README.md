# Dev preview

The editor in a browser, without Tauri. For visual checks while the app shell does not exist.

    npm run dev
    # http://127.0.0.1:5173/dev/preview.html            sample document
    # http://127.0.0.1:5173/dev/preview.html?diff       with the diff that a save writes
    # http://127.0.0.1:5173/dev/preview.html?file=tables.md   a file from tests/corpus
    # http://127.0.0.1:5173/dev/preview.html?theme=dark  a forced theme (light or dark)
    # http://127.0.0.1:5173/dev/settings.html?os=linux   the settings window

## Screenshots and recording (Playwright WebKit)

Playwright WebKit does not run on Arch (it needs Ubuntu libraries), so it runs in the Playwright container.
Start `npm run dev` first.

    mkdir -p /tmp/marky-capture
    docker run --rm --network host --user $(id -u):$(id -g) -e HOME=/tmp \
      -v $PWD:/work:ro -v /tmp/marky-capture:/out -w /work \
      mcr.microsoft.com/playwright:v1.65.1-noble node dev/capture.mjs

## Benchmarks

The benchmarks show if Marky stays fast and small. Each value has a limit in `dev/bench-limits.mjs`. A value above its limit gives a warning, but does not fail: the speed of a machine changes from run to run.

    npm run bench          # frontend in WebKit (Playwright container): open 1,000 and 5,000 lines, typing, save
    npm run build && dev/check-size.sh   # the size of dist/ and of the files that load at the start
    npx tauri build --no-bundle && dev/measure-app.sh       # Linux: cold start and memory of the release app
    npx tauri build --no-bundle && dev/measure-app-mac.sh   # macOS: memory of the release app

CI runs the frontend benchmark and the size check for each pull request, and the Linux app benchmark on `main`. The results are in the summary of each job.
