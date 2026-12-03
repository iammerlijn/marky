// Prints benchmark results with their limits (dev/bench-limits.mjs) as a markdown table.
//   node dev/bench-report.mjs "<title>" '{"open1000Ms": 120, ...}'
// In GitHub Actions, the table also goes to the job summary, and a value above its limit gives a
// warning. The exit code is 0 also then: the limits only report.
import { appendFileSync } from 'node:fs'
import { limits } from './bench-limits.mjs'

const [title, json] = process.argv.slice(2)
const results = JSON.parse(json)
const rows = ['| Benchmark | Value | Limit | |', '|---|--:|--:|---|']
for (const [key, value] of Object.entries(results)) {
  const metric = limits[key]
  if (!metric) throw new Error(`No limit for ${key} in dev/bench-limits.mjs`)
  const over = value > metric.limit
  rows.push(`| ${metric.label} | ${value} ${metric.unit} | ${metric.limit} ${metric.unit} | ${over ? '⚠️ above the limit' : ''} |`)
  if (over && process.env.GITHUB_ACTIONS) {
    console.log(`::warning title=Benchmark::${metric.label}: ${value} ${metric.unit}, the limit is ${metric.limit} ${metric.unit}`)
  }
}
const table = `### ${title}\n\n${rows.join('\n')}\n`
console.log(table)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`)
