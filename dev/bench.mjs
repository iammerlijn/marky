// The frontend benchmark: dev/bench.html in WebKit, with 1,000 and 5,000 lines, 3 runs each.
// Prints the medians with their limits (dev/bench-report.mjs). Build the page first:
// `npx vite build --config dev/vite.bench.config.ts`. `npm run bench` does both in the Playwright
// container. BENCH_URL uses another server, for example the dev server: http://127.0.0.1:5173.
import { webkit } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'

const RUNS = 3
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

async function bench(browser, base, lines) {
  const runs = []
  for (let run = 1; run <= RUNS; run++) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`${base}/dev/bench.html?lines=${lines}`)
    await page.waitForSelector('body[data-result]', { timeout: 120000 })
    const result = JSON.parse(await page.evaluate(() => document.body.dataset.result))
    console.log(`${lines} lines, run ${run}:`, JSON.stringify(result))
    runs.push(result)
    await page.close()
  }
  return (key) => median(runs.map((r) => r[key]))
}

// Also after an error: stop the preview server and the browser, so that port 5174 is free again.
let server
let browser
try {
  let base = process.env.BENCH_URL
  if (!base) {
    base = 'http://127.0.0.1:5174'
    server = spawn('npx', ['vite', 'preview', '--config', 'dev/vite.bench.config.ts'], { stdio: 'ignore' })
    for (let i = 0; ; i++) {
      if (await fetch(base).then(() => true, () => false)) break
      if (i === 100) throw new Error('vite preview did not start')
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  browser = await webkit.launch()
  const small = await bench(browser, base, 1000)
  const large = await bench(browser, base, 5000)
  const results = {
    open1000Ms: small('openToFirstPaintMs'),
    open5000Ms: large('openToFirstPaintMs'),
    typingMedianMs: large('typingMedianMs'),
    typingP95Ms: large('typingP95Ms'),
    saveMs: large('saveMedianMs'),
  }
  execFileSync('node', ['dev/bench-report.mjs', 'Frontend (WebKit)', JSON.stringify(results)], { stdio: 'inherit' })
} finally {
  await browser?.close()
  server?.kill()
}
