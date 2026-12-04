import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { scenario as linksHeavy } from '../scenarios/links-heavy/scenario.ts'
import { scenario as splitMatrix } from '../scenarios/split-matrix/scenario.ts'
import { buildApp } from './build.ts'
import { startServer } from './server.ts'
import { UsageError, cacheDir, log, onCleanup } from './util.ts'
import { resolveVariant } from './variants.ts'
import type { AppBuild } from './build.ts'
import type { Scenario } from './protocol.ts'
import type { Target } from './run.ts'
import type { Variant } from './variants.ts'

export const SCENARIOS: Array<Scenario> = [splitMatrix, linksHeavy]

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
    return SCENARIOS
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
