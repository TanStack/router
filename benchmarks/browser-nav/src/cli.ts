import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { scenario as splitMatrix } from '../scenarios/split-matrix/scenario.ts'
import { analyzeCell, statesOf } from './analyze.ts'
import { browserModes, describeBrowser, launchBrowsers } from './browser.ts'
import { buildApp } from './build.ts'
import { manual, serve } from './manual.ts'
import {
  SCENARIOS,
  assertScenariosValid,
  browserOf,
  list,
  prepare,
  selectScenarios,
} from './prepare.ts'
import { formatCell } from './report.ts'
import { NETWORK, runCell } from './run.ts'
import {
  BusyMachineError,
  UsageError,
  acquireLock,
  cacheDir,
  log,
  onCleanup,
  resultsDir,
  runCleanups,
  waitForQuietMachine,
} from './util.ts'
import {
  buildWorktreePackages,
  cleanCache,
  listCache,
  pin,
  resolveVariant,
} from './variants.ts'
import type { CellResult } from './analyze.ts'
import type { Arm, Cell, NetPreset } from './run.ts'

const USAGE = `TanStack Router browser navigation benchmark (local only, real Chromium)

Usage: node benchmarks/browser-nav/src/cli.ts [command] [options]
   or: pnpm -s benchmark:browser-nav [command] [options]

Commands:
  run (default)   build baseline + candidate, run an interleaved A/B, report
  selftest        A/A plus injected one-frame delay and 3 ms spin on the --candidate build
  pin <name>      snapshot this checkout's built router packages (use as pinned:<name>)
  manual          headed Chrome + DevTools with both variants side by side
  serve           build and serve both variants, print their URLs
  list            scenarios, pins, and cached git trees
  generate        regenerate the committed routeTree.gen.ts files
  clean [--pins]  delete cached trees and builds (and pins)

Options:
  --baseline <spec>     merge-base (default) | <git ref> | worktree | pinned:<name> | path:<dir>
  --candidate <spec>    same specs; default worktree
  --scenario a,b        ${SCENARIOS.map((s) => (s.extra ? `${s.name}*` : s.name)).join(', ')}
                        (default: all without *; manual: split-matrix)
  --cpu 1,4             CPU throttling rates (default: per scenario)
  --net none,fast4g,slow4g  network presets; non-none runs are cold-only (default: none)
  --matrix              every cpu × net combination (pruned)
  --replicas N          ABBA replicas, even (default 6, --quick 4)
  --laps N              measured warm laps per arm (default 5, --quick 3)
  --quick               fewer replicas and laps for inner loops
  --browser chromium|chrome   bundled Chromium (default) or installed Chrome
  --browser-mode A[,B]  headless (default, new headless) | headless-shell | headed;
                        two modes run the baseline arms in A and the candidate arms in B
  --headed              same as --browser-mode headed
  --trace               trace every asset state: busy/workToCommit, DevTools traces per state
  --no-build            do not build the worktree's router packages
  --fail-on-regression  exit 3 when a primary metric is slower
  --json                print a JSON summary on stdout (tables go to stderr)
  --dry-run             print the run plan and estimated runtime, then exit
  --out <dir>           result directory (default results/<timestamp>)
  --timeout <min>       abort after this many minutes (default max(30, 2 × estimate + 5))
  --lock-timeout <min>  wait for another run's machine lock (default 10)
  --noise-ms N          noise band in ms (default 1)
  --noise-pct N         noise band in % of baseline (default 3)
  --max-busy N          fail (exit 4) if other work keeps more than N% of all CPU cores
                        busy before building or before a replica (default 50)
  --load-wait S         seconds to wait for the CPUs to calm down first (default 120)
  --allow-load          measure anyway on a busy machine (load is still recorded)

Exit codes: 0 completed, 1 failure, 2 usage error, 3 regression (--fail-on-regression),
4 machine too busy to measure (see --max-busy / --allow-load).
Docs: benchmarks/browser-nav/README.md`

const OPTIONS = {
  baseline: { type: 'string', default: 'merge-base' },
  candidate: { type: 'string', default: 'worktree' },
  scenario: { type: 'string' },
  cpu: { type: 'string' },
  net: { type: 'string' },
  matrix: { type: 'boolean', default: false },
  replicas: { type: 'string' },
  laps: { type: 'string' },
  quick: { type: 'boolean', default: false },
  browser: { type: 'string' },
  'browser-mode': { type: 'string' },
  headed: { type: 'boolean', default: false },
  trace: { type: 'boolean', default: false },
  'no-build': { type: 'boolean', default: false },
  'fail-on-regression': { type: 'boolean', default: false },
  json: { type: 'boolean', default: false },
  'dry-run': { type: 'boolean', default: false },
  out: { type: 'string' },
  timeout: { type: 'string' },
  'lock-timeout': { type: 'string', default: '10' },
  'noise-ms': { type: 'string', default: '1' },
  'noise-pct': { type: 'string', default: '3' },
  'max-busy': { type: 'string', default: '50' },
  'load-wait': { type: 'string', default: '120' },
  'allow-load': { type: 'boolean', default: false },
  pins: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const

type Values = ReturnType<
  typeof parseArgs<{ options: typeof OPTIONS }>
>['values']

function number(
  values: Values,
  name: keyof Values,
  fallback: number,
  options: { integer?: boolean; min?: number; max?: number } = {},
) {
  const raw = values[name]
  if (raw === undefined) {
    return fallback
  }
  const parsed = Number(raw)
  const min = options.min ?? 0
  const max = options.max ?? Infinity
  if (
    !Number.isFinite(parsed) ||
    parsed < min ||
    parsed > max ||
    (options.integer && !Number.isInteger(parsed))
  ) {
    throw new UsageError(
      `--${name} must be ${options.integer ? 'an integer' : 'a number'} ≥ ${min}${max < Infinity ? ` and ≤ ${max}` : ''}`,
    )
  }
  return parsed
}

function planCells(values: Values) {
  const scenarios = selectScenarios(values.scenario)
  if (values.matrix && (values.cpu || values.net)) {
    throw new UsageError('--matrix already sets --cpu and --net')
  }
  const cpus = (values.matrix ? ['1', '4'] : list(values.cpu))?.map((cpu) => {
    const rate = Number(cpu)
    if (!Number.isInteger(rate) || rate < 1) {
      throw new UsageError('--cpu takes integer rates ≥ 1')
    }
    return rate
  })
  const nets = (
    values.matrix
      ? ['none', 'fast4g', 'slow4g']
      : (list(values.net) ?? ['none'])
  ) as Array<NetPreset>
  for (const net of nets) {
    if (net !== 'none' && !Object.hasOwn(NETWORK, net)) {
      throw new UsageError(`Unknown --net preset "${net}"`)
    }
  }
  const cells: Array<Cell> = []
  for (const scenario of scenarios) {
    for (const cpu of cpus ?? [scenario.cpu]) {
      for (const net of nets) {
        if (net !== 'none' && !scenario.chunks) {
          log(
            `Note: skipping ${scenario.name} with --net ${net} (no route chunks to load)`,
          )
          continue
        }
        cells.push({ scenario, cpu, net })
      }
    }
  }
  if (!cells.length) {
    throw new UsageError(
      'The selected scenario/cpu/net combinations measure nothing',
    )
  }
  return cells
}

// Constants fitted to measured runs (Apple M1 Max, shared load): about 0.7 s
// per page open and 0.05 s + 0.05 s × CPU rate per click including cooldown.
function estimateSeconds(cell: Cell, replicas: number, laps: number) {
  const steps = cell.scenario.steps.length
  const firstVisits = cell.scenario.steps.filter(
    (step) => step.firstVisit,
  ).length
  // Hover dwells, averaged over the steps.
  const hover =
    cell.scenario.steps.reduce((sum, step) => sum + (step.hoverMs ?? 0), 0) /
    1000 /
    steps
  const interrupts = cell.scenario.steps.filter((step) => step.interrupts)
  const click =
    (0.05 + 0.05 * cell.cpu) * (1 + interrupts.length / steps) + hover
  let clicks = steps * (1 + laps)
  let pages = 1
  let wait = 0
  if (cell.net !== 'none') {
    clicks = steps
    wait = (firstVisits * NETWORK[cell.net].latency) / 1000
  } else if (cell.scenario.chunks) {
    clicks = steps * (3 + laps)
    pages = 2
  }
  return 4 * replicas * (pages * (0.7 + click) + clicks * click + wait)
}

function minutes(seconds: number) {
  return `${(seconds / 60).toFixed(1)} min`
}

function environment(browsers: Record<string, unknown>) {
  const cpus = os.cpus()
  return {
    browsers,
    os: `${os.platform()} ${os.release()} ${os.arch()}`,
    cpu: cpus[0]?.model,
    cores: cpus.length,
    node: process.version,
    loadAverage: os.loadavg(),
  }
}

/**
 * Waits for a quiet machine (or fails with exit 4) before building and before
 * each replica, so shared-machine load cannot silently become the result.
 */
function loadGate(values: Values) {
  const options = {
    maxBusy: number(values, 'max-busy', 50, { min: 1, max: 100 }) / 100,
    graceSeconds: number(values, 'load-wait', 120),
    allowLoad: values['allow-load'],
  }
  return {
    options,
    wait: (label: string) => waitForQuietMachine({ ...options, label }),
    beforeReplica: async (replica: number) => {
      if (!options.allowLoad) {
        await waitForQuietMachine({
          ...options,
          label: `before replica ${replica + 1}`,
        })
      }
    },
  }
}

function writeResults(
  outDir: string,
  report: Record<string, unknown>,
  markdown: string,
) {
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(
    path.join(outDir, 'result.json'),
    JSON.stringify(report, null, 2),
  )
  fs.writeFileSync(path.join(outDir, 'result.md'), `${markdown}\n`)
  log(`Results: ${path.join(outDir, 'result.md')} and result.json`)
}

/** Compact machine-readable summary for `--json` (result.json has everything). */
function summaryOf(cells: Array<{ result: CellResult }>) {
  return cells.map(({ result }) => ({
    scenario: result.scenario,
    cpu: result.cpu,
    net: result.net,
    primary: result.primary,
    regressions: result.regressions,
    aggregate: result.aggregate.map((row) => ({
      metric: `${row.state}.${row.metric}`,
      ...row.comparison,
      coverage: row.coverage,
    })),
    perStep: result.perStep.map((row) => ({
      step: row.step,
      metric: `${row.state}.${row.metric}`,
      ...row.comparison,
    })),
    withinBuild: result.withinBuild,
    timeline: result.timeline,
    replicaBusy: result.replicaBusy,
    comparisons: result.comparisons,
    issues: result.issues,
    outliers: result.outliers,
  }))
}

/** One-line progress summary of a cell's primary metrics. */
function headline(result: CellResult) {
  const rows = result.aggregate.filter((row) =>
    result.net === 'none'
      ? row.state === 'warm' && result.primary.includes(row.metric)
      : row.state === 'cold' && row.metric === 'paint',
  )
  return rows
    .map(
      (row) =>
        `${row.state}.${row.metric} ${row.comparison.delta >= 0 ? '+' : ''}${row.comparison.delta.toFixed(2)} ms [${row.comparison.low.toFixed(2)}, ${row.comparison.high.toFixed(2)}] ${row.comparison.verdict}`,
    )
    .concat(
      result.regressions.length
        ? [`${result.regressions.length} regressions`]
        : [],
    )
    .join(' · ')
}

async function runCommand(values: Values) {
  const quick = values.quick
  const replicas = number(values, 'replicas', quick ? 4 : 6, {
    integer: true,
    min: 2,
  })
  const laps = number(values, 'laps', quick ? 3 : 5, { integer: true, min: 1 })
  if (replicas < 2 || replicas % 2) {
    throw new UsageError('--replicas must be an even number ≥ 2')
  }
  if (laps < 1) {
    throw new UsageError('--laps must be ≥ 1')
  }
  const cells = planCells(values)
  const estimate = cells.reduce(
    (sum, cell) => sum + estimateSeconds(cell, replicas, laps),
    0,
  )
  log('Run plan:')
  for (const cell of cells) {
    log(
      `  ${cell.scenario.name} · cpu ${cell.cpu}x · net ${cell.net} · ${statesOf(cell).join('/')} · ${replicas} replicas × ${cell.net === 'none' ? `${laps} laps` : '1 cold lap'} · ~${minutes(estimateSeconds(cell, replicas, laps))}`,
    )
  }
  log(`Estimated measurement time: ~${minutes(estimate)} (plus builds)`)
  const timeoutMinutes = number(
    values,
    'timeout',
    Math.max(30, (2 * estimate) / 60 + 5),
    { min: 0.1, max: MAX_TIMEOUT_MINUTES },
  )
  if (values.timeout !== undefined && timeoutMinutes * 60 < estimate) {
    throw new UsageError(
      `The estimate exceeds --timeout ${timeoutMinutes}; narrow the run or raise --timeout`,
    )
  }
  const browserName = browserOf(values.browser, 'chromium')
  const modes = browserModes(values['browser-mode'], values.headed)
  const gate = loadGate(values)
  if (values['dry-run']) {
    return 0
  }
  setGlobalTimeout(timeoutMinutes)
  await acquireLock(number(values, 'lock-timeout', 10) * 60_000)
  const busyBefore = await gate.wait('before building')
  const started = Date.now()
  const outDir = path.resolve(
    values.out ??
      path.join(resultsDir, new Date().toISOString().replace(/[:.]/g, '-')),
  )
  const scenarios = [...new Set(cells.map((cell) => cell.scenario))]
  const prepared = await prepare(values, scenarios)
  const loadBefore = os.loadavg()
  const launched = await launchBrowsers(browserName, modes)
  const browsers = {
    baseline: launched.baseline.browser,
    candidate: launched.candidate.browser,
  }
  const band = {
    ms: number(values, 'noise-ms', 1),
    percent: number(values, 'noise-pct', 3),
  }
  const done: Array<{ result: CellResult; arms: Array<Arm> }> = []
  const sections: Array<string> = []
  const header = [
    '## TanStack Router browser navigation benchmark',
    '',
    `- baseline: ${prepared.variants.baseline.description}`,
    `- candidate: ${prepared.variants.candidate.description}`,
    modes.baseline === modes.candidate
      ? `- browser: ${describeBrowser(launched.baseline.info)}`
      : `- browser: baseline ${describeBrowser(launched.baseline.info)}; candidate ${describeBrowser(launched.candidate.info)} (the arms use different browser modes, so deltas include the mode difference)`,
    `- machine: ${os.cpus()[0]?.model}, ${os.platform()}`,
  ].join('\n')
  // A busy machine stops the run (exit 4), but finished cells are kept.
  let busy: BusyMachineError | undefined
  for (const cell of cells) {
    log(`Measuring ${cell.scenario.name} · cpu ${cell.cpu}x · net ${cell.net}…`)
    const cellStarted = Date.now()
    let run
    try {
      run = await runCell(
        browsers,
        prepared.targets[cell.scenario.name]!,
        cell,
        {
          replicas,
          laps,
          trace: values.trace,
          outDir,
          beforeReplica: gate.beforeReplica,
        },
      )
    } catch (error) {
      if (!(error instanceof BusyMachineError)) {
        throw error
      }
      busy = error
      break
    }
    const result = analyzeCell(cell, run, replicas, band)
    const seconds = (Date.now() - cellStarted) / 1000
    log(
      `  measured in ${minutes(seconds)} (estimated ${minutes(estimateSeconds(cell, replicas, laps))})`,
    )
    done.push({ result: { ...result, seconds }, arms: run.arms })
    sections.push(formatCell(result, { replicas, laps }))
    log(`  ${headline(result)}`)
  }
  const regressions = done.flatMap(({ result }) => result.regressions)
  const stopped = busy
    ? `**Stopped early** after ${done.length} of ${cells.length} sections: ${busy.message}`
    : undefined
  const markdown = [header, ...(stopped ? [stopped] : []), ...sections].join(
    '\n\n',
  )
  const report = {
    command: process.argv.slice(2).join(' '),
    stoppedEarly: busy?.message,
    createdAt: new Date().toISOString(),
    durationSeconds: (Date.now() - started) / 1000,
    estimatedSeconds: estimate,
    environment: {
      ...environment({
        baseline: launched.baseline.info,
        candidate: launched.candidate.info,
      }),
      loadAverageBefore: loadBefore,
      loadAverageAfter: os.loadavg(),
      cpuBusyBefore: busyBefore,
      loadGate: gate.options,
    },
    protocol: { replicas, laps, band, trace: values.trace },
    variants: prepared.variants,
    builds: prepared.builds,
    regressions,
    cells: done.map(({ result, arms }) => ({ ...result, arms })),
  }
  writeResults(outDir, report, markdown)
  if (values.json) {
    log(`\n${markdown}\n`)
    process.stdout.write(
      `${JSON.stringify({ resultDir: outDir, stoppedEarly: busy?.message, regressions, cells: summaryOf(done) }, null, 2)}\n`,
    )
  } else {
    process.stdout.write(`${markdown}\n`)
  }
  if (busy) {
    throw busy
  }
  return regressions.length && values['fail-on-regression'] ? 3 : 0
}

async function selftest(values: Values) {
  const replicas = 4
  const laps = 3
  const cell: Cell = { scenario: splitMatrix, cpu: 1, net: 'none' }
  const browserName = browserOf(values.browser, 'chromium')
  const modes = browserModes(values['browser-mode'], values.headed)
  if (modes.baseline !== modes.candidate) {
    throw new UsageError('selftest takes one --browser-mode')
  }
  setGlobalTimeout(
    number(values, 'timeout', 30, { min: 0.1, max: MAX_TIMEOUT_MINUTES }),
  )
  const gate = loadGate(values)
  await acquireLock(number(values, 'lock-timeout', 10) * 60_000)
  await gate.wait('before building')
  const outDir = path.resolve(
    values.out ??
      path.join(
        resultsDir,
        `selftest-${new Date().toISOString().replace(/[:.]/g, '-')}`,
      ),
  )
  // The injections live in the scenario app, so any router build can be checked.
  const prepared = await prepare(
    {
      baseline: values.candidate,
      candidate: values.candidate,
      'no-build': values['no-build'],
    },
    [splitMatrix],
  )
  const launched = await launchBrowsers(browserName, modes)
  const browser = launched.baseline.browser
  const band = {
    ms: number(values, 'noise-ms', 1),
    percent: number(values, 'noise-pct', 3),
  }
  const none = (result: CellResult, metric: string) =>
    result.perStep.find(
      (row) =>
        row.state === 'warm' && row.step === 'none' && row.metric === metric,
    )!.comparison
  const checks = [
    {
      name: 'A/A (no injection)',
      inject: undefined,
      // paint is frame-quantized, so under some load it can be inconclusive;
      // the A/A fails only on a false verdict or a non-equivalent commit.
      verify: (result: CellResult) => {
        const commit = none(result, 'commit')
        const verdicts = result.perStep.filter(
          (row) =>
            row.comparison.verdict === 'faster' ||
            row.comparison.verdict === 'slower',
        )
        return commit.verdict === 'same' && !verdicts.length
          ? null
          : `expected none.commit "same" and no FASTER/SLOWER per-step verdicts, got ${commit.verdict} and ${verdicts.length} verdicts (${verdicts.map((row) => `${row.state}.${row.metric} ${row.step}`).join(', ')})`
      },
    },
    {
      name: 'one-frame delay (?inject=frame)',
      inject: 'frame',
      verify: (result: CellResult) => {
        const paint = none(result, 'paint')
        const frame = result.frameInterval
        // Calibration checks accuracy against a known input, not the power
        // of a regression test with only four paired replicas.
        return paint.low >= 0.5 * frame && paint.high <= 1.5 * frame
          ? null
          : `expected none.paint within 0.5–1.5 × ${frame.toFixed(1)} ms, got [${paint.low.toFixed(2)}, ${paint.high.toFixed(2)}] ms`
      },
    },
    {
      name: '3 ms spin (?inject=spin)',
      inject: 'spin',
      verify: (result: CellResult) => {
        const commit = none(result, 'commit')
        return commit.low >= 2 && commit.high <= 4.5
          ? null
          : `expected none.commit within 2–4.5 ms, got [${commit.low.toFixed(2)}, ${commit.high.toFixed(2)}] ms`
      },
    },
  ]
  const sections: Array<string> = []
  const outcomes: Array<{
    check: string
    error: string | null
    result: CellResult
  }> = []
  for (const check of checks) {
    log(`Selftest: ${check.name}…`)
    const run = await runCell(
      { baseline: browser, candidate: browser },
      prepared.targets[splitMatrix.name]!,
      cell,
      {
        replicas,
        laps,
        trace: values.trace,
        outDir: path.join(outDir, check.inject ?? 'control'),
        inject: check.inject,
        beforeReplica: gate.beforeReplica,
      },
    )
    const result = analyzeCell(cell, run, replicas, band)
    let error = check.verify(result)
    if (!error && values.trace) {
      const work = result.aggregate.find(
        (row) => row.state === 'warm' && row.metric === 'busy',
      )
      if (
        !work ||
        work.coverage?.baseline !== 1 ||
        work.coverage.candidate !== 1
      ) {
        error = 'missing warm renderer tasks for traced clicks'
      } else {
        const busy = none(result, 'busy').delta
        if (
          check.inject === 'frame' &&
          Math.abs(busy) > 0.5 * result.frameInterval
        ) {
          error = `frame wait counted as ${busy.toFixed(2)} ms of renderer work`
        } else if (check.inject === 'spin' && (busy < 2 || busy > 4.5)) {
          error = `expected 2–4.5 ms more renderer work, got ${busy.toFixed(2)} ms`
        }
      }
    }
    outcomes.push({ check: check.name, error, result })
    const section = `## Selftest: ${check.name} — ${error ? `FAIL: ${error}` : 'PASS'}\n\n${formatCell(result, { replicas, laps })}`
    sections.push(section)
    log(`\n${section}\n`)
  }
  const markdown = sections.join('\n\n')
  writeResults(
    outDir,
    {
      createdAt: new Date().toISOString(),
      environment: environment({ baseline: launched.baseline.info }),
      outcomes,
    },
    markdown,
  )
  const failed = outcomes.filter((outcome) => outcome.error)
  process.stdout.write(
    values.json
      ? `${JSON.stringify(
          outcomes.map(({ check, error }) => ({ check, pass: !error, error })),
          null,
          2,
        )}\n`
      : `${outcomes.map(({ check, error, result }) => `${error ? 'FAIL' : 'PASS'} ${check} (CPU busy per replica ${result.replicaBusy.map((busy) => `${Math.round(busy * 100)}%`).join(', ')})${error ? `: ${error}` : ''}`).join('\n')}\n`,
  )
  return failed.length ? 1 : 0
}

/** Node fires longer timers (over 2^31 − 1 ms) right away. */
const MAX_TIMEOUT_MINUTES = 35_000

function setGlobalTimeout(minutesValue: number) {
  setTimeout(() => {
    log(`Timed out after ${minutesValue} min`)
    void runCleanups().finally(() => process.exit(1))
  }, minutesValue * 60_000).unref()
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: OPTIONS,
    allowPositionals: true,
    strict: true,
  })
  const command = positionals[0] ?? 'run'
  if (values.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  assertScenariosValid()
  switch (command) {
    case 'run':
      return runCommand(values)
    case 'selftest':
      return selftest(values)
    case 'pin': {
      const name = positionals[1]
      if (!name) {
        throw new UsageError('Usage: pin <name>')
      }
      await acquireLock(number(values, 'lock-timeout', 10) * 60_000)
      await pin(name, { build: !values['no-build'] })
      return 0
    }
    case 'manual':
      return manual(values)
    case 'serve':
      return serve(values)
    case 'list': {
      const cache = listCache()
      const lines = [
        'Scenarios:',
        ...SCENARIOS.map(
          (s) =>
            `  ${s.name.padEnd(14)} cpu ${s.cpu}x · ${s.steps.length} steps · ${s.extra ? '(opt-in) ' : ''}${s.description}`,
        ),
        `Pins: ${cache.pins.join(', ') || '(none)'}`,
        `Cached git trees: ${cache.trees.join(', ') || '(none)'}`,
      ]
      process.stdout.write(`${lines.join('\n')}\n`)
      return 0
    }
    case 'generate': {
      process.env.NODE_ENV = 'production'
      if (!values['no-build']) {
        await buildWorktreePackages()
      }
      const variant = await resolveVariant('worktree', 'candidate', {
        build: false,
      })
      const staging = path.join(cacheDir, 'builds', `${process.pid}-generate`)
      onCleanup(() => fs.rmSync(staging, { recursive: true, force: true }))
      for (const scenario of selectScenarios(values.scenario)) {
        await buildApp(variant, scenario, staging, { writeBackRouteTree: true })
        log(`Regenerated scenarios/${scenario.name}/src/routeTree.gen.ts`)
      }
      return 0
    }
    case 'clean':
      // A running benchmark may still load cached builds.
      await acquireLock(number(values, 'lock-timeout', 10) * 60_000)
      cleanCache({ pins: values.pins })
      return 0
    default:
      throw new UsageError(`Unknown command "${command}"\n\n${USAGE}`)
  }
}

let interrupted = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    interrupted = true
    log(`Received ${signal}, cleaning up…`)
    void runCleanups().finally(() => process.exit(1))
  })
}

main().then(
  async (code) => {
    await runCleanups()
    // Let a large --json summary reach a piped reader before exiting.
    await new Promise((resolve) => process.stdout.write('', resolve))
    process.exit(interrupted ? 1 : code)
  },
  async (error: unknown) => {
    await runCleanups()
    if (interrupted) {
      // In-flight work fails once the browser closes; the signal is the cause.
      return
    }
    if (
      error instanceof UsageError ||
      (error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')
    ) {
      log((error as Error).message)
      process.exit(2)
    }
    if (error instanceof BusyMachineError) {
      log(error.message)
      process.exit(4)
    }
    log(error instanceof Error ? (error.stack ?? error.message) : String(error))
    process.exit(1)
  },
)
