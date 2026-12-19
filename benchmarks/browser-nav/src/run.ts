import fs from 'node:fs'
import path from 'node:path'
import { busyBetween, cpuTimes } from '../../machine.ts'
import { analyzeTrace } from './trace.ts'
import { log, sleep } from './util.ts'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import type {
  CacheState,
  ClickRecord,
  Scenario,
  Signal,
  Step,
} from './protocol.ts'
import type { TraceMetrics } from './trace.ts'

export type NetPreset = 'none' | 'fast4g' | 'slow4g'

/** DevTools' presets of the same name (devtools-frontend NetworkManager.ts). */
export const NETWORK: Record<
  Exclude<NetPreset, 'none'>,
  { latency: number; downloadThroughput: number; uploadThroughput: number }
> = {
  fast4g: {
    latency: 60 * 2.75,
    downloadThroughput: ((9 * 1000 * 1000) / 8) * 0.9,
    uploadThroughput: ((1.5 * 1000 * 1000) / 8) * 0.9,
  },
  slow4g: {
    latency: 150 * 3.75,
    downloadThroughput: ((1.6 * 1000 * 1000) / 8) * 0.9,
    uploadThroughput: ((750 * 1000) / 8) * 0.9,
  },
}

const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'toplevel',
  'blink.user_timing',
  'latencyInfo',
  'loading',
  'v8.execute',
]

export interface Cell {
  scenario: Scenario
  cpu: number
  net: NetPreset
}

export interface ArmRecord extends ClickRecord, Partial<TraceMetrics> {
  state: CacheState
  step: string
  kind: string
  /** Steps with `interrupts`: when the superseded loader was aborted and settled, ms after this click. */
  interruptedAbort?: number | null
  interruptedEnd?: number | null
}

interface PlanEntry {
  step: Step
  state: CacheState | null
  /** The unmeasured click whose navigation `step` interrupts. */
  interrupted?: boolean
}

export interface Arm {
  variant: 'baseline' | 'candidate'
  replica: number
  frameInterval: number
  /** The page as the app saw it when it became ready. */
  display: { devicePixelRatio: number; visibility: string; focused: boolean }
  records: Array<ArmRecord>
  /** Fetch invariant violations (fatal for the worktree variant). */
  issues: Array<string>
}

export interface RunOptions {
  replicas: number
  laps: number
  trace: boolean
  /** Directory for saved traces and failure screenshots. */
  outDir: string
}

export interface Target {
  url: string
  label: 'baseline' | 'candidate'
  /** Enforce fetch invariants (worktree builds) instead of reporting them. */
  strict: boolean
}

/** Waits for page → Node signals without adding work to the page. */
function createSignals() {
  let waiter: {
    type: Signal['type']
    resolve: (signal: Signal) => void
  } | null = null
  return {
    push(signal: Signal) {
      if (waiter && waiter.type === signal.type) {
        const { resolve } = waiter
        waiter = null
        resolve(signal)
      }
    },
    /**
     * Arms a waiter before the action that triggers the signal. The returned
     * promise never rejects unawaited: a failed action is reported instead.
     */
    next<T extends Signal['type']>(type: T, timeoutMs: number, what: string) {
      const promise = new Promise<Extract<Signal, { type: T }>>(
        (resolve, reject) => {
          const timer = setTimeout(() => {
            waiter = null
            reject(
              new Error(`Timed out after ${timeoutMs} ms waiting for ${what}`),
            )
          }, timeoutMs)
          waiter = {
            type,
            resolve: (signal) => {
              clearTimeout(timer)
              resolve(signal as Extract<Signal, { type: T }>)
            },
          }
        },
      )
      promise.catch(() => {})
      return promise
    },
  }
}

/**
 * The first click in a document pays one-time costs (first input, first Link
 * handler run), so every page starts with an unmeasured navigation to the
 * unsplit `/prime` route.
 */
const PRIME: Step = {
  name: 'prime',
  kind: 'prime',
  click: 'to-prime',
  expect: 'prime',
  firstVisit: false,
}

/** Trace files written by this run; files left by earlier runs are replaced. */
const savedTraces = new Set<string>()

function chunksOf(scenario: Scenario, kind: string) {
  return Object.values(scenario.routes).find((route) => route.kind === kind)!
    .chunks
}

function checkFetches(record: ArmRecord, cell: Cell): string | null {
  const chunks = chunksOf(cell.scenario, record.kind)
  const where = `${record.step} (${record.state})`
  const count = record.js.length
  if (record.state === 'warm' || chunks === 0) {
    return count ? `${where} fetched ${count} JS files, expected none` : null
  }
  const byCommit = record.js.filter((file) => file.end <= record.commit!).length
  if (byCommit < chunks) {
    return `${where} fetched ${byCommit} JS files by commit, expected at least ${chunks}`
  }
  if (record.state === 'cold' && record.js.some((f) => f.transferSize === 0)) {
    return `${where} was served from the HTTP cache`
  }
  if (record.state === 'cached' && record.js.some((f) => f.transferSize > 0)) {
    return `${where} went to the network`
  }
  if (
    cell.net !== 'none' &&
    record.state === 'cold' &&
    record.js.some((f) => f.wait < 0.9 * NETWORK[cell.net as 'fast4g'].latency)
  ) {
    return `${where} did not see the emulated ${cell.net} latency`
  }
  return null
}

/** A warm lap is not a substitute for a missing or wrongly attributed click. */
export function validateClick(
  record: ClickRecord,
  step: Step,
  interruptedAfter?: number,
) {
  if (interruptedAfter !== undefined) {
    if (record.markerId !== null) {
      throw new Error(
        `${step.name}: interrupted navigation rendered "${record.markerId}"`,
      )
    }
    if (
      record.beforeNavigate === null ||
      record.beforeNavigate >= interruptedAfter ||
      record.loaderStart === null ||
      record.loaderStart >= interruptedAfter ||
      (record.loaderEnd !== null && record.loaderEnd < interruptedAfter) ||
      (record.aborted !== null && record.aborted < interruptedAfter)
    ) {
      throw new Error(
        `${step.name}: ${step.interrupts} had no pending loader at the second click`,
      )
    }
    return
  }
  if (record.markerId !== step.expect) {
    throw new Error(
      `${step.name}: expected marker "${step.expect}", got "${record.markerId}"`,
    )
  }
  const { commit, paint, present } = record
  if (
    commit === null ||
    !Number.isFinite(commit) ||
    commit < 0 ||
    paint === null ||
    !Number.isFinite(paint) ||
    paint < commit ||
    (present !== null && (!Number.isFinite(present) || present < paint))
  ) {
    throw new Error(
      `${step.name}: invalid marker timing (commit ${commit}, paint ${paint}, present ${present})`,
    )
  }
  const mode = step.splitPreload
  if (!mode) {
    return
  }
  const { split, loaderStart, loaderEnd, preloadStart, preloadEnd, js } = record
  const source =
    mode === 'disabled' ? 'click' : mode === 'intent' ? 'intent' : 'hover'
  if (
    !split ||
    !(split.hover < 0) ||
    split.calls !== 1 ||
    split.source !== source
  ) {
    throw new Error(
      `${step.name}: expected one ${source} loader after pointer entry, got ${JSON.stringify(split)}`,
    )
  }
  if (source === 'click') {
    if (
      preloadStart !== null ||
      loaderStart === null ||
      loaderStart < 0 ||
      loaderEnd === null ||
      loaderEnd > commit
    ) {
      throw new Error(
        `${step.name}: expected a blocking loader after the click`,
      )
    }
  } else if (
    loaderStart !== null ||
    preloadStart === null ||
    preloadStart < split.hover ||
    preloadStart >= 0 ||
    preloadEnd === null ||
    preloadEnd > commit ||
    (mode === 'idle-hover-fast' ? preloadEnd <= 0 : preloadEnd >= 0)
  ) {
    throw new Error(
      `${step.name}: expected a single ${mode === 'idle-hover-fast' ? 'in-flight' : 'completed'} preload reused by the click (start ${preloadStart}, end ${preloadEnd}, commit ${commit})`,
    )
  }
  const chunk = js[0]
  if (
    chunk &&
    (js.length !== 1 ||
      chunk.end > (preloadStart ?? loaderStart!) ||
      (source === 'click'
        ? chunk.start < 0
        : source === 'intent'
          ? chunk.start < split.hover
          : chunk.end >= split.hover))
  ) {
    throw new Error(
      `${step.name}: unexpected split chunk timing relative to hover (${split.hover}) and loader (${preloadStart ?? loaderStart}): ${JSON.stringify(js)}`,
    )
  }
}

async function runArm(
  browser: Browser,
  target: Target,
  cell: Cell,
  replica: number,
  options: RunOptions & { inject?: string },
): Promise<Arm> {
  const { scenario } = cell
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  })
  const signals = createSignals()
  let seq = 0
  const errors: Array<string> = []
  const records: Array<ArmRecord> = []
  let frameInterval = 0
  let display: Arm['display'] | undefined
  const url = options.inject
    ? `${target.url}?inject=${options.inject}`
    : target.url
  let page: Page | undefined

  async function openPage() {
    const opened = await context.newPage()
    page = opened
    seq = 0
    await opened.exposeBinding('__tsrBenchSignal', (_source, signal: Signal) =>
      signals.push(signal),
    )
    opened.on('pageerror', (error) =>
      errors.push(`pageerror: ${error.message}`),
    )
    opened.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(`console error: ${message.text()}`)
      }
    })
    const ready = signals.next('ready', 30_000, 'the app to become ready')
    await opened.goto(url, { waitUntil: 'load', timeout: 30_000 })
    const signal = await ready
    if (signal.variant !== target.label) {
      throw new Error(
        `Expected the ${target.label} app at ${url}, got "${signal.variant}"`,
      )
    }
    frameInterval = signal.frameInterval
    display = signal.display
    const cdp = await context.newCDPSession(opened)
    if (cell.cpu > 1) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cell.cpu })
    }
    if (cell.net !== 'none') {
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        connectionType: 'cellular4g',
        ...NETWORK[cell.net],
      })
    }
    return opened
  }

  /** Clicks the steps once; returns which clicks are measured, and as what. */
  async function lap(
    current: Page,
    state: CacheState | null,
    firstVisitsOnly: boolean,
    steps: Array<Step> = scenario.steps,
  ) {
    const plan: Array<PlanEntry> = []
    for (const step of steps) {
      const link = current.getByTestId(step.click)
      if (step.interrupts) {
        await current.getByTestId(step.interrupts).click({ timeout: 10_000 })
        seq++
        plan.push({ step, state: null, interrupted: true })
      }
      if (step.hoverMs !== undefined) {
        await link.hover({ timeout: 10_000 })
        // Keep the long dwells matched even when intent must fetch a cold module.
        const latency =
          step.splitPreload && step.hoverMs && cell.net !== 'none'
            ? NETWORK[cell.net].latency
            : 0
        await sleep(step.hoverMs + latency)
      }
      const done = signals.next('done', 10_000, `${step.name} to paint`)
      await link.click({ timeout: 10_000 })
      const signal = await done
      seq++
      if (signal.seq !== seq) {
        throw new Error(
          `${step.name}: expected paint for click ${seq}, received ${signal.seq}`,
        )
      }
      if (errors.length) {
        throw new Error(errors.join('\n'))
      }
      plan.push({
        step,
        state: state && (!firstVisitsOnly || step.firstVisit) ? state : null,
      })
      await sleep(50 * cell.cpu)
    }
    return plan
  }

  async function collect(
    current: Page,
    plan: Array<PlanEntry>,
    traceBuffers: Array<Buffer> = [],
  ) {
    const collected = await current.evaluate(() => window.__tsrBench!.collect())
    if (collected.length !== plan.length) {
      throw new Error(
        `Expected ${plan.length} click records, got ${collected.length}`,
      )
    }
    // Untraced clicks (prime, warmup) simply find no trace interaction.
    const trace = traceBuffers.length
      ? analyzeTrace(
          {
            traceEvents: traceBuffers.flatMap(
              (buffer) => JSON.parse(buffer.toString('utf8')).traceEvents ?? [],
            ),
          },
          collected,
        )
      : undefined
    collected.forEach((record, i) => {
      const { step, state, interrupted } = plan[i]!
      validateClick(
        record,
        step,
        interrupted ? collected[i + 1]!.clickAt - record.clickAt : undefined,
      )
      if (interrupted) {
        return
      }
      if (state) {
        const before = plan[i - 1]?.interrupted ? collected[i - 1] : undefined
        const relative = (time: number | null) =>
          time === null ? null : time + before!.clickAt - record.clickAt
        records.push({
          ...record,
          ...trace?.[i],
          ...(before && {
            interruptedAbort: relative(before.aborted),
            interruptedEnd: relative(before.loaderEnd),
          }),
          state,
          step: step.name,
          kind: step.kind,
        })
      }
    })
  }

  /** Runs a lap under CDP tracing when `--trace` is on; saves the first trace per state. */
  async function traced(
    current: Page,
    state: CacheState,
    buffers: Array<Buffer>,
    run: () => Promise<Array<PlanEntry>>,
  ) {
    if (!options.trace) {
      return run()
    }
    await browser.startTracing(current, { categories: TRACE_CATEGORIES })
    const plan = await run()
    const buffer = await browser.stopTracing()
    buffers.push(buffer)
    const file = path.join(
      options.outDir,
      'traces',
      `${scenario.name}-cpu${cell.cpu}-${cell.net}-${state}-${target.label}.json`,
    )
    if (!savedTraces.has(file)) {
      savedTraces.add(file)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, buffer)
    }
    return plan
  }

  try {
    const first = await openPage()
    const firstTraces: Array<Buffer> = []
    const prime = await lap(first, null, false, [PRIME])
    const coldPlan = [
      ...prime,
      ...(scenario.chunks
        ? await traced(first, 'cold', firstTraces, () =>
            lap(first, 'cold', true),
          )
        : []),
    ]
    if (cell.net !== 'none') {
      await collect(first, coldPlan, firstTraces)
    } else {
      const warmup = await lap(first, null, false)
      const warmPlan = await traced(first, 'warm', firstTraces, async () => {
        const plan = []
        for (let i = 0; i < options.laps; i++) {
          plan.push(...(await lap(first, 'warm', false)))
        }
        return plan
      })
      await collect(first, [...coldPlan, ...warmup, ...warmPlan], firstTraces)
      if (scenario.chunks) {
        await first.close()
        const second = await openPage()
        const secondTraces: Array<Buffer> = []
        const prime2 = await lap(second, null, false, [PRIME])
        const cached = await traced(second, 'cached', secondTraces, () =>
          lap(second, 'cached', true),
        )
        await collect(second, [...prime2, ...cached], secondTraces)
      }
    }
  } catch (error) {
    if (page && !page.isClosed()) {
      const file = path.join(
        options.outDir,
        `failure-${scenario.name}-${target.label}-r${replica}.png`,
      )
      fs.mkdirSync(options.outDir, { recursive: true })
      await page.screenshot({ path: file }).catch(() => {})
      log(`Saved a screenshot of the failing page: ${file}`)
    }
    if (errors.length) {
      throw new Error(errors.join('\n'), { cause: error })
    }
    throw error
  } finally {
    await context.close()
  }

  if (errors.length) {
    throw new Error(errors.join('\n'))
  }
  const issues = records
    .map((record) => checkFetches(record, cell))
    .filter((issue): issue is string => issue !== null)
  if (
    issues.length &&
    (target.strict || scenario.steps.some((step) => step.splitPreload))
  ) {
    throw new Error(
      `Fetch invariants failed for ${target.label}:\n${issues.join('\n')}`,
    )
  }
  return {
    variant: target.label,
    replica,
    frameInterval,
    display: display!,
    records,
    issues,
  }
}

export interface CellRun {
  arms: Array<Arm>
  /** Share of all CPU cores busy while each replica ran (this run included). */
  replicaBusy: Array<number>
}

/** Runs all replicas of one cell in ABBA/BAAB order, each variant in its browser. */
export async function runCell(
  browsers: Record<'baseline' | 'candidate', Browser>,
  targets: { baseline: Target; candidate: Target },
  cell: Cell,
  options: RunOptions & {
    inject?: string
    /** Called before each replica, e.g. to wait for a quiet machine. */
    beforeReplica?: (replica: number) => Promise<void>
  },
): Promise<CellRun> {
  const arms: Array<Arm> = []
  const replicaBusy: Array<number> = []
  for (let replica = 0; replica < options.replicas; replica++) {
    await options.beforeReplica?.(replica)
    const from = cpuTimes()
    const order =
      replica % 2 === 0
        ? (['baseline', 'candidate', 'candidate', 'baseline'] as const)
        : (['candidate', 'baseline', 'baseline', 'candidate'] as const)
    for (const label of order) {
      const target = targets[label]
      arms.push(
        await runArm(browsers[label], target, cell, replica, {
          ...options,
          inject: label === 'candidate' ? options.inject : undefined,
        }),
      )
    }
    replicaBusy.push(busyBetween(from, cpuTimes()))
    log(
      `  replica ${replica + 1}/${options.replicas} done (CPU ${Math.round(replicaBusy.at(-1)! * 100)}% busy)`,
    )
  }
  return { arms, replicaBusy }
}
