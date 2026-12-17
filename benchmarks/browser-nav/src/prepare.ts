import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { buildApp } from './build.ts'
import { startServer } from './server.ts'
import { UsageError, cacheDir, harnessRoot, log, onCleanup } from './util.ts'
import { resolveVariant } from './variants.ts'
import type { AppBuild } from './build.ts'
import type { Scenario } from './protocol.ts'
import type { Target } from './run.ts'
import type { Variant } from './variants.ts'

/** Problems in a scenario definition, found before anything is built. */
export function validateScenario(scenario: Scenario, dir: string) {
  const problems: Array<string> = []
  if (scenario.name !== dir) {
    problems.push(`name "${scenario.name}" must match its directory "${dir}"`)
  }
  const routes = Object.values(scenario.routes)
  const kinds = new Set(routes.map((route) => route.kind))
  const prime = scenario.routes['/prime']
  if (prime?.kind !== 'prime' || prime.chunks || prime.groupings.length) {
    problems.push('needs an unsplit "/prime" route of kind "prime"')
  }
  for (const kind of kinds) {
    const chunks = new Set(
      routes
        .filter((route) => route.kind === kind)
        .map((route) => route.chunks),
    )
    if (chunks.size > 1) {
      problems.push(`routes of kind "${kind}" declare different chunk counts`)
    }
  }
  if (!scenario.primary.length) {
    problems.push('needs at least one primary metric')
  }
  for (const metric of scenario.primary) {
    if (metric !== 'paint' && metric !== 'commit') {
      problems.push(`primary metric "${metric}" must be "paint" or "commit"`)
    }
  }
  const chunked = routes.some((route) => route.chunks > 0)
  if (chunked !== scenario.chunks) {
    problems.push(
      `chunks is ${scenario.chunks}, but ${chunked ? 'some' : 'no'} route has its own chunk`,
    )
  }
  const names = new Set<string>()
  for (const step of scenario.steps) {
    if (names.has(step.name)) {
      problems.push(`duplicate step name "${step.name}"`)
    }
    names.add(step.name)
    if (!kinds.has(step.kind)) {
      problems.push(
        `step "${step.name}" has kind "${step.kind}", which no route has`,
      )
    }
    if (!step.click || !step.expect) {
      problems.push(`step "${step.name}" needs click and expect`)
    }
    if (
      step.hoverMs !== undefined &&
      !(Number.isFinite(step.hoverMs) && step.hoverMs >= 0)
    ) {
      problems.push(`step "${step.name}" needs a hoverMs ≥ 0`)
    }
    const chunks = routes.find((route) => route.kind === step.kind)?.chunks
    if (step.splitPreload && (chunks !== 1 || step.hoverMs === undefined)) {
      problems.push(`step "${step.name}" needs one split chunk and a hover`)
    } else if (step.hoverMs !== undefined && chunks && !step.splitPreload) {
      problems.push(`step "${step.name}" hovers a split route`)
    }
    if (step.hoverMs !== undefined && step.interrupts !== undefined) {
      problems.push(
        `step "${step.name}" cannot both hover and interrupt; the dwell would let the interrupted navigation finish`,
      )
    }
    if (
      step.interrupts !== undefined &&
      (!step.interrupts || step.interrupts === step.click)
    ) {
      problems.push(
        `step "${step.name}" must interrupt a link other than the one it clicks`,
      )
    }
  }
  if (!scenario.steps.length) {
    problems.push('needs at least one step')
  }
  return problems
}

/** Every `scenarios/<name>/scenario.ts`, validated. */
async function loadScenarios() {
  const dir = path.join(harnessRoot, 'scenarios')
  const scenarios: Array<Scenario> = []
  const problems: Array<string> = []
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'scenario.ts')
    if (!fs.existsSync(file)) {
      continue
    }
    let scenario: Scenario | undefined
    try {
      ;({ scenario } = (await import(pathToFileURL(file).href)) as {
        scenario?: Scenario
      })
    } catch (error) {
      problems.push(`scenarios/${name}: ${(error as Error).message}`)
      continue
    }
    let invalid: Array<string>
    try {
      invalid = scenario
        ? validateScenario(scenario, name)
        : ['does not export `scenario`']
    } catch (error) {
      invalid = [`is malformed: ${(error as Error).message}`]
    }
    problems.push(...invalid.map((problem) => `scenarios/${name}: ${problem}`))
    if (scenario && !invalid.length) {
      scenarios.push(scenario)
    }
  }
  // Default scenarios first, then opt-in extras.
  scenarios.sort((a, b) => Number(!!a.extra) - Number(!!b.extra))
  return { scenarios, problems }
}

const loaded = await loadScenarios()
export const SCENARIOS = loaded.scenarios

/** Fails (exit 2) when a scenario definition is invalid, before anything is built. */
export function assertScenariosValid() {
  if (loaded.problems.length) {
    throw new UsageError(`Invalid scenarios:\n${loaded.problems.join('\n')}`)
  }
}

export function list(raw: string | undefined) {
  return raw
    ? raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : undefined
}

export function selectScenarios(raw: string | undefined) {
  const names = list(raw)
  if (!names) {
    return SCENARIOS.filter((scenario) => !scenario.extra)
  }
  return names.map((name) => {
    const scenario = SCENARIOS.find((entry) => entry.name === name)
    if (!scenario) {
      throw new UsageError(
        `Unknown scenario "${name}" (choose from ${SCENARIOS.map((s) => s.name).join(', ')})`,
      )
    }
    return scenario
  })
}

export interface Prepared {
  variants: { baseline: Variant; candidate: Variant }
  builds: Record<string, { baseline: AppBuild; candidate: AppBuild }>
  targets: Record<string, { baseline: Target; candidate: Target }>
}

/** Resolves both variants, builds every scenario app against each, and serves them. */
export async function prepare(
  values: { baseline?: string; candidate?: string; 'no-build'?: boolean },
  scenarios: Array<Scenario>,
): Promise<Prepared> {
  process.env.NODE_ENV = 'production'
  const build = !values['no-build']
  const baseline = await resolveVariant(
    values.baseline ?? 'merge-base',
    'baseline',
    { build },
  )
  const candidate =
    (values.candidate ?? 'worktree') === (values.baseline ?? 'merge-base')
      ? { ...baseline, label: 'candidate' as const }
      : await resolveVariant(values.candidate ?? 'worktree', 'candidate', {
          build: build && baseline.spec !== 'worktree',
        })
  log(`baseline:  ${baseline.description}`)
  log(`candidate: ${candidate.description}`)
  const staging = path.join(cacheDir, 'builds', `${process.pid}-${Date.now()}`)
  onCleanup(() => fs.rmSync(staging, { recursive: true, force: true }))
  const builds: Prepared['builds'] = {}
  const targets: Prepared['targets'] = {}
  for (const scenario of scenarios) {
    const baseBuild = await buildApp(baseline, scenario, staging)
    const candBuild =
      candidate.id === baseline.id
        ? baseBuild
        : await buildApp(candidate, scenario, staging)
    builds[scenario.name] = { baseline: baseBuild, candidate: candBuild }
    if (baseBuild.jsHash === candBuild.jsHash) {
      log(
        `Note: ${scenario.name} JavaScript is identical for both variants (an A/A comparison)`,
      )
    }
    const servers = {
      baseline: await startServer(baseBuild.dir, 'baseline'),
      candidate: await startServer(candBuild.dir, 'candidate'),
    }
    onCleanup(() => servers.baseline.close())
    onCleanup(() => servers.candidate.close())
    targets[scenario.name] = {
      baseline: {
        url: servers.baseline.url,
        label: 'baseline',
        strict: baseline.worktree,
      },
      candidate: {
        url: servers.candidate.url,
        label: 'candidate',
        strict: candidate.worktree,
      },
    }
  }
  return { variants: { baseline, candidate }, builds, targets }
}

/** Validated `--browser`, with a per-command default. */
export function browserOf(
  value: string | undefined,
  fallback: 'chromium' | 'chrome',
) {
  const browser = value ?? fallback
  if (browser !== 'chromium' && browser !== 'chrome') {
    throw new UsageError('--browser must be chromium or chrome')
  }
  if (browser === 'chromium' && !fs.existsSync(chromium.executablePath())) {
    throw new UsageError(
      'Playwright Chromium is not installed; run `pnpm exec playwright install chromium`',
    )
  }
  return browser
}
