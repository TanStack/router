// Aggregates `benchmark-results/<variant>.json` (written by
// `tests/benchmark.spec.ts`) into a Markdown comparison against `cold`.
import fs from 'node:fs'
import path from 'node:path'

const dir = path.join(import.meta.dirname, '../benchmark-results')
const variants = ['cold', 'default', 'traverse', 'opt-in', 'custom-evict']
const results = Object.fromEntries(
  variants
    .filter((v) => fs.existsSync(path.join(dir, `${v}.json`)))
    .map((v) => [v, JSON.parse(fs.readFileSync(path.join(dir, `${v}.json`)))]),
)
const present = Object.keys(results)
const rates = [...new Set(present.flatMap((v) => Object.keys(results[v])))]

const lines = []
for (const rate of rates) {
  lines.push(
    `\n### ${rate}x CPU throttling (median click→paint ms / click→commit ms [/ click→ready ms]; speedup vs. cold (ready, else paint); mounts/nav)\n`,
    `| Scenario | ${present.join(' | ')} |`,
    `|---|${present.map(() => '---:').join('|')}|`,
  )
  const scenarios = Object.keys(results[present[0]][rate] ?? {})
  for (const scenario of scenarios) {
    // Dashboard rows compare click→ready, which includes Suspense data.
    const headline = (s) => s?.medianReadyMs ?? s?.medianPaintMs
    const cold = headline(results.cold?.[rate]?.[scenario])
    const cells = present.map((v) => {
      const s = results[v][rate]?.[scenario]
      if (!s) {
        return 'n/a'
      }
      const ready = s.medianReadyMs === undefined ? '' : ` / ${s.medianReadyMs}`
      const speedup =
        cold && v !== 'cold' ? ` (${(cold / headline(s)).toFixed(1)}×)` : ''
      return `${s.medianPaintMs} / ${s.medianCommitMs}${ready}${speedup}; ${s.mountsPerNav}`
    })
    lines.push(`| ${scenario} | ${cells.join(' | ')} |`)
  }
}
console.log(lines.join('\n'))
