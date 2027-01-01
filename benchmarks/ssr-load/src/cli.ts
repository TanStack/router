import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { main, runJobs } from '../../with-machine.ts'
import { formatSummary, summarizeResults } from './summary.ts'
import type { Round } from './measure.ts'
import type { Level, Result } from './summary.ts'

const project = path.resolve(import.meta.dirname, '..')
const repo = path.resolve(project, '../..')
const builds = path.join(project, '.cache')

const usage = `Find the maximum requests per second of a TanStack Start server (local only)

pnpm benchmark:ssr-load                      Build this checkout and measure it
pnpm benchmark:ssr-load build <name>         Build this checkout and keep the server as <name>
pnpm benchmark:ssr-load <server> [server…]   Measure servers in turn, compared with the first one

A server is "current" (this checkout, rebuilt), the <name> of a saved build, or name=path.
The path is a Nitro output directory or a JavaScript file that listens on PORT.

  --connections 1,8,32,64,128,256   Connection counts to try
  --rounds N          Fresh servers per target (default 6)
  --duration S        Measured seconds per connection count (default 10)
  --warmup S          Seconds of load before the first measurement (default 10)
  --smoke             Check that everything works; prints no measurements
  --lock-timeout minutes --max-busy percent --load-wait seconds --allow-load`

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    connections: { type: 'string', default: '1,8,32,64,128,256' },
    rounds: { type: 'string', default: '6' },
    duration: { type: 'string', default: '10' },
    warmup: { type: 'string', default: '10' },
    smoke: { type: 'boolean', default: false },
    'lock-timeout': { type: 'string' },
    'max-busy': { type: 'string' },
    'load-wait': { type: 'string' },
    'allow-load': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h' },
  },
})

function positive(name: string, text: string, integer = false) {
  const value = Number(text)
  if (!(value > 0 && value < Infinity) || (integer && value % 1)) {
    throw new Error(
      `${name} must be a positive ${integer ? 'integer' : 'number'}`,
    )
  }
  return value
}

function buildDir(name: string) {
  if (!/^[\w.-]+$/.test(name) || /^\.+$/.test(name)) {
    throw new Error(`Invalid build name "${name}"`)
  }
  return path.join(builds, name)
}

function buildJob() {
  return {
    phase: 'building',
    command: path.join(repo, 'node_modules/.bin/nx'),
    args: [
      'run',
      '@benchmarks/ssr-load:build:app',
      '--outputStyle=stream',
      '--skipRemoteCache',
    ],
    cwd: repo,
    env: { NX_DAEMON: 'false' },
  }
}

function saveBuild(name: string) {
  const git = (...args: Array<string>) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  const dir = buildDir(name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.cpSync(path.join(project, 'app/.output'), dir, { recursive: true })
  const revision = {
    sha: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain') !== '',
  }
  fs.writeFileSync(path.join(dir, 'revision.json'), JSON.stringify(revision))
}

function resolveServer(target: string) {
  const separator = target.indexOf('=')
  const name = separator < 0 ? target : target.slice(0, separator)
  const location =
    separator < 0 ? buildDir(name) : path.resolve(target.slice(separator + 1))
  const entry = [
    location,
    path.join(location, 'server/index.mjs'),
    path.join(location, '.output/server/index.mjs'),
  ].find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile())
  if (!name || !entry) {
    throw new Error(
      `No server at ${location}. ${separator < 0 ? `Create it with "pnpm benchmark:ssr-load build ${name}".` : ''}`,
    )
  }
  const revision = path.join(location, 'revision.json')
  return {
    name,
    entry,
    revision: fs.existsSync(revision)
      ? (JSON.parse(fs.readFileSync(revision, 'utf8')) as unknown)
      : undefined,
  }
}

async function measure(targets: Array<string>) {
  const { smoke } = values
  const rounds = smoke ? 1 : positive('--rounds', values.rounds, true)
  const plan = {
    connections: smoke
      ? [1, 8]
      : values.connections
          .split(',')
          .map((count) => positive('--connections', count, true)),
    duration: smoke ? 1 : positive('--duration', values.duration),
    warmup: smoke ? 1 : positive('--warmup', values.warmup),
  }
  // The load check protects measurements. A smoke run has none.
  const load = { ...values, 'allow-load': smoke || values['allow-load'] }

  // Report a wrong name or path before spending time on the build.
  targets.filter((target) => target !== 'current').forEach(resolveServer)
  if (targets.includes('current')) {
    const code = await runJobs('ssr-load', [buildJob()], '0', load)
    if (code) {
      return code
    }
    saveBuild('current')
  }
  const servers = targets.map(resolveServer)
  const results: Array<Result> = servers.map(({ name }) => ({
    name,
    rounds: [],
  }))
  const cpuBusy: Array<number> = []
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssr-load-'))
  try {
    for (let round = 0; round < rounds; round++) {
      // Every server takes every position equally often, up to a remainder.
      for (let position = 0; position < servers.length; position++) {
        const index = (round + position) % servers.length
        const { name, entry } = servers[index]!
        const output = path.join(temp, `${round}-${index}.json`)
        const options: Round = { ...plan, entry, output }
        const phase = `round ${round + 1}/${rounds} ${name}`
        console.error(phase)
        const code = await runJobs(
          'ssr-load',
          [
            {
              phase,
              command: process.execPath,
              args: [
                path.join(import.meta.dirname, 'measure.ts'),
                JSON.stringify(options),
              ],
            },
          ],
          '0',
          { ...load, onBusy: (busy) => cpuBusy.push(busy) },
        )
        if (code) {
          return code
        }
        results[index]!.rounds.push(
          JSON.parse(fs.readFileSync(output, 'utf8')) as Array<Level>,
        )
      }
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
  if (smoke) {
    console.log('Smoke run passed. It was too short to measure anything.')
    return 0
  }
  const summary = summarizeResults(results)
  const report = path.join(
    repo,
    'artifacts/benchmarks',
    `ssr-load-${new Date().toISOString().replaceAll(':', '-')}.json`,
  )
  fs.mkdirSync(path.dirname(report), { recursive: true })
  fs.writeFileSync(
    report,
    `${JSON.stringify(
      {
        node: process.version,
        platform: `${process.platform} ${process.arch}`,
        cpu: os.cpus()[0]?.model,
        rounds,
        ...plan,
        cpuBusy,
        servers,
        summary,
        results,
      },
      null,
      2,
    )}\n`,
  )
  console.log(formatSummary(summary))
  console.error(`Report: ${report}`)
  return 0
}

await main(async () => {
  if (values.help) {
    console.log(usage)
    return 0
  }
  if (!process.env.TSR_BENCHMARK_OWNER) {
    if (process.env.CI && process.env.CI !== 'false') {
      throw new Error('ssr-load is local only. Unset CI to run it.')
    }
    // One reservation covers the builds and every round.
    return runJobs(
      'ssr-load',
      [
        {
          phase: 'starting',
          command: process.execPath,
          args: [import.meta.filename, ...process.argv.slice(2)],
        },
      ],
      values['lock-timeout'],
    )
  }
  if (positionals[0] === 'build') {
    const name = positionals[1]
    if (!name || positionals.length > 2) {
      throw new Error(usage)
    }
    buildDir(name)
    const code = await runJobs('ssr-load', [buildJob()], '0')
    if (!code) {
      saveBuild(name)
    }
    return code
  }
  const targets = positionals.length ? positionals : ['current']
  return measure(targets)
})
