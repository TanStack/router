import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { BENCHMARK_NAME, benchmarkRow } from './history-data.mjs'
import { SCENARIOS } from './measure.mjs'
import { recordedBaseline } from './recorded-baseline.mjs'

const script = fileURLToPath(
  new URL('./recorded-baseline.mjs', import.meta.url),
)
const sha = 'a'.repeat(40)

/** @param {string} id @param {number} size */
function metric(id, size) {
  return {
    id,
    initialRawBytes: size,
    rawBytes: size * 2,
    initialBrotliBytes: size / 4,
    brotliBytes: size / 2,
    initialGzipBytes: size / 3,
    gzipBytes: size,
  }
}

/** @param {string} id @param {number} size */
function published(id, size) {
  return {
    commit: { id },
    benches: SCENARIOS.map((scenario) =>
      benchmarkRow(metric(scenario.id, size)),
    ),
  }
}

/** @param {Array<ReturnType<typeof published>>} entries */
function history(...entries) {
  return { entries: { [BENCHMARK_NAME]: entries } }
}

test('reuses only a complete published measurement of the exact commit', () => {
  assert.deepEqual(
    recordedBaseline(
      history(published(sha, 1200), published('b'.repeat(40), 900)),
      sha,
    ),
    {
      source: 'history',
      sha,
      metrics: SCENARIOS.map(({ id }) => metric(id, 1200)),
    },
  )

  const partial = published(sha, 1200)
  partial.benches.pop()
  const blank = published(sha, 1200)
  blank.benches = blank.benches.map((bench, index) =>
    index === 0 ? { ...bench, extra: '' } : bench,
  )
  for (const entry of [
    published(sha.slice(0, 12), 1200),
    published('b'.repeat(40), 1200),
    partial,
    blank,
  ]) {
    assert.equal(recordedBaseline(history(entry), sha), undefined)
  }
})

test('CLI writes a baseline only when the commit was published', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bundle-size-recorded-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const historyPath = path.join(dir, 'data.js')
  await fs.writeFile(
    historyPath,
    `window.BENCHMARK_DATA = ${JSON.stringify(history(published(sha, 1200)))};`,
  )
  /** @param {string} commit */
  const run = (commit) => {
    const output = path.join(dir, `${commit}.json`)
    execFileSync(process.execPath, [
      script,
      '--history',
      historyPath,
      '--sha',
      commit,
      '--output',
      output,
    ])
    return fs.readFile(output, 'utf8').then(JSON.parse, () => undefined)
  }

  assert.equal((await run(sha))?.source, 'history')
  assert.equal(await run('b'.repeat(40)), undefined)
})
