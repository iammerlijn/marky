// The limits of the benchmarks (dev/bench-report.mjs). A value above its limit gives a warning in
// CI. It does not fail the job: the GitHub runners do not always run at the same speed.
export const limits = {
  // dev/bench.mjs: the frontend in WebKit, the median of 3 runs. Open: from the text to the painted
  // document. The targets of issue 3.
  open1000Ms: { label: 'Open 1,000 lines', unit: 'ms', limit: 300 },
  open5000Ms: { label: 'Open 5,000 lines', unit: 'ms', limit: 1000 },
  // Typing in the middle of 5,000 lines, to the next frame. One frame is about 17 ms. Above 33 ms,
  // a frame is lost.
  typingMedianMs: { label: 'Typing, median', unit: 'ms', limit: 25 },
  typingP95Ms: { label: 'Typing, p95', unit: 'ms', limit: 33 },
  saveMs: { label: 'Save 5,000 lines', unit: 'ms', limit: 50 },
  // dev/check-size.sh: the scripts and styles that the window loads at the start, not compressed.
  // Most of dist/ loads later. 716 KB on 2026-11-30.
  startFilesKb: { label: 'Start files (JS and CSS)', unit: 'KB', limit: 900 },
  // dev/measure-app.sh: the Linux release app under xvfb, the median of 5 starts. Start: from the
  // process start to the painted document. Memory: PSS of the app and its WebKit processes.
  // 2026-11-30 under xvfb: 201 ms, 281 MB and 297 MB. The memory target of 200 MB is not met yet:
  // most of it is the base cost of WebKitGTK (issue 2).
  coldStartMs: { label: 'Cold start', unit: 'ms', limit: 500 },
  memory1TabMb: { label: 'Memory, 1 tab', unit: 'MB', limit: 350 },
  memory10TabsMb: { label: 'Memory, 10 tabs', unit: 'MB', limit: 350 },
}
