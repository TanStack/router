import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { benchName, cpuSimulationExecArgv } from '../cpu-simulation'
import { checkBenchNames, validateBenchSource } from '../check-bench-names.mjs'
import {
  evaluateWalltimeGate,
  isWalltimeRelevantFile,
} from '../walltime-gate.mjs'

const originalEnv = {
  CODSPEED_ENV: process.env.CODSPEED_ENV,
  CODSPEED_RUNNER_MODE: process.env.CODSPEED_RUNNER_MODE,
}

function setCodSpeedEnv(mode?: string) {
  if (mode === undefined) {
    delete process.env.CODSPEED_ENV
    delete process.env.CODSPEED_RUNNER_MODE
    return
  }
  process.env.CODSPEED_ENV = 'true'
  process.env.CODSPEED_RUNNER_MODE = mode
}

afterEach(() => {
  if (originalEnv.CODSPEED_ENV === undefined) {
    delete process.env.CODSPEED_ENV
  } else {
    process.env.CODSPEED_ENV = originalEnv.CODSPEED_ENV
  }
  if (originalEnv.CODSPEED_RUNNER_MODE === undefined) {
    delete process.env.CODSPEED_RUNNER_MODE
  } else {
    process.env.CODSPEED_RUNNER_MODE = originalEnv.CODSPEED_RUNNER_MODE
  }
})

describe('dual-series walltime helpers', () => {
  it('namespaces benchmark names only in CodSpeed walltime mode', () => {
    setCodSpeedEnv(undefined)
    expect(benchName('ssr request loop (react)')).toBe(
      'ssr request loop (react)',
    )

    setCodSpeedEnv('simulation')
    expect(benchName('ssr request loop (react)')).toBe(
      'ssr request loop (react)',
    )

    setCodSpeedEnv('memory')
    expect(benchName('ssr request loop (react)')).toBe(
      'ssr request loop (react)',
    )

    setCodSpeedEnv('walltime')
    expect(benchName('ssr request loop (react)')).toBe(
      'ssr request loop (react) [walltime]',
    )
  })

  it('provides distinct V8 tuning flags for walltime without disabling optimizing compilers', () => {
    setCodSpeedEnv(undefined)
    expect(cpuSimulationExecArgv()).toEqual([])

    setCodSpeedEnv('walltime')
    const walltimeFlags = cpuSimulationExecArgv()
    expect(walltimeFlags.length).toBeGreaterThan(0)
    expect(walltimeFlags).not.toContain('--no-maglev')
    expect(walltimeFlags).not.toContain('--always-sparkplug')
  })
})

describe('check-bench-names invariant validator', () => {
  it('validates all router-core and SSR dual-series benchmark files in the repository', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../..')
    const result = checkBenchNames(repoRoot)

    expect(result.errors).toEqual([])
    expect(result.byRoot['benchmarks/router-core']?.files).toBeGreaterThan(0)
    expect(result.byRoot['benchmarks/router-core']?.benches).toBeGreaterThan(0)
    expect(result.byRoot['benchmarks/ssr']?.files).toBeGreaterThan(0)
    expect(result.byRoot['benchmarks/ssr']?.benches).toBeGreaterThan(0)
  })

  it('accepts multiline benchName calls and URLs inside strings while rejecting unwrapped, aliased, or modified benches', () => {
    const validMultiline = `
      const url = 'https://example.com/bench(ignored)'
      test('ssr', async ({ bench }) => {
        await bench(
          benchName('ssr example (react)'),
          async () => runLoop(url),
        ).run(benchOptions)
      })
    `
    expect(validateBenchSource(validMultiline, 'valid.bench.ts')).toEqual({
      benchCount: 1,
      errors: [],
    })

    const unwrapped = `
      test('ssr', async ({ bench }) => {
        await bench('missing wrapper', async () => {}).run(benchOptions)
      })
    `
    expect(
      validateBenchSource(unwrapped, 'unwrapped.bench.ts').errors,
    ).toHaveLength(1)

    const modifiers = `
      test('ssr', async ({ bench }) => {
        await bench.only(benchName('only'), async () => {}).run(benchOptions)
        await bench.skip(benchName('skip'), async () => {}).run(benchOptions)
        await bench.skipIf(true)(benchName('cond'), async () => {}).run(benchOptions)
      })
    `
    expect(
      validateBenchSource(modifiers, 'modifiers.bench.ts').errors,
    ).toHaveLength(3)

    const aliased = `
      import { bench as b } from 'vitest'
      b('bypass', () => {})
    `
    expect(
      validateBenchSource(aliased, 'aliased.bench.ts').errors,
    ).toHaveLength(1)

    const empty = `test('ssr', async () => {})`
    expect(validateBenchSource(empty, 'empty.bench.ts').errors).toHaveLength(1)
  })
})

describe('walltime-gate', () => {
  const stubGit = (overrides?: {
    commitExists?: (sha: string) => boolean
    changedFiles?: (before: string, after: string) => Array<string>
    commitCount?: (before: string, after: string) => number
    headSubject?: (sha: string) => string
  }) => ({
    commitExists: overrides?.commitExists ?? (() => true),
    changedFiles: overrides?.changedFiles ?? (() => []),
    commitCount: overrides?.commitCount ?? (() => 1),
    headSubject: overrides?.headSubject ?? (() => 'feat(router-core): change'),
  })

  it('classifies walltime-relevant paths using the exclusion rules', () => {
    expect(isWalltimeRelevantFile('packages/router-core/src/router.ts')).toBe(
      true,
    )
    expect(
      isWalltimeRelevantFile('packages/react-start-server/src/index.ts'),
    ).toBe(true)
    expect(isWalltimeRelevantFile('benchmarks/cpu-simulation.ts')).toBe(true)
    expect(
      isWalltimeRelevantFile('benchmarks/ssr/scenarios/head/shared.ts'),
    ).toBe(true)
    expect(isWalltimeRelevantFile('pnpm-lock.yaml')).toBe(true)
    expect(isWalltimeRelevantFile('tsconfig.json')).toBe(true)

    expect(
      isWalltimeRelevantFile('packages/eslint-plugin-router/src/rules/foo.ts'),
    ).toBe(false)
    expect(
      isWalltimeRelevantFile('packages/react-router-devtools/src/index.tsx'),
    ).toBe(false)
    expect(
      isWalltimeRelevantFile('packages/router-core/src/not-devtools-pkg.ts'),
    ).toBe(true)
    expect(
      isWalltimeRelevantFile('packages/router-core/tests/router.test.ts'),
    ).toBe(false)
    expect(isWalltimeRelevantFile('packages/router-core/README.md')).toBe(false)
    expect(isWalltimeRelevantFile('benchmarks/ssr/bench-utils.test.ts')).toBe(
      false,
    )
    expect(isWalltimeRelevantFile('benchmarks/walltime-gate.mjs')).toBe(false)
    expect(isWalltimeRelevantFile('benchmarks/client-nav/react/app.tsx')).toBe(
      false,
    )
    expect(isWalltimeRelevantFile('docs/router/guide.md')).toBe(false)
  })

  it('gates workflow_dispatch, pull_request, and push events accurately', () => {
    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'workflow_dispatch',
          INPUT_RUN_WALLTIME: 'true',
          CODSPEED_MACRO_ENABLED: '',
          GITHUB_REF: 'refs/heads/feature',
          DEFAULT_BRANCH: 'main',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(true)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'workflow_dispatch',
          INPUT_RUN_WALLTIME: 'true',
          CODSPEED_MACRO_ENABLED: '',
          GITHUB_REF: 'refs/heads/main',
          DEFAULT_BRANCH: 'main',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(false)

    // PR gating: disabled macro var, draft, fork, unlabeled vs labeled
    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'pull_request',
          CODSPEED_MACRO_ENABLED: '',
          PR_DRAFT: 'false',
          PR_HEAD_REPO: 'TanStack/router',
          GITHUB_REPOSITORY: 'TanStack/router',
          PR_HAS_PERFORMANCE_LABEL: 'true',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'pull_request',
          CODSPEED_MACRO_ENABLED: 'true',
          PR_DRAFT: 'true',
          PR_HEAD_REPO: 'TanStack/router',
          GITHUB_REPOSITORY: 'TanStack/router',
          PR_HAS_PERFORMANCE_LABEL: 'true',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'pull_request',
          CODSPEED_MACRO_ENABLED: 'true',
          PR_DRAFT: 'false',
          PR_HEAD_REPO: 'contributor/router',
          GITHUB_REPOSITORY: 'TanStack/router',
          PR_HAS_PERFORMANCE_LABEL: 'true',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'pull_request',
          CODSPEED_MACRO_ENABLED: 'true',
          PR_DRAFT: 'false',
          PR_HEAD_REPO: 'TanStack/router',
          GITHUB_REPOSITORY: 'TanStack/router',
          PR_HAS_PERFORMANCE_LABEL: 'false',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'pull_request',
          CODSPEED_MACRO_ENABLED: 'true',
          PR_DRAFT: 'false',
          PR_HEAD_REPO: 'TanStack/router',
          GITHUB_REPOSITORY: 'TanStack/router',
          PR_HAS_PERFORMANCE_LABEL: 'true',
        },
        stubGit(),
      ).runWalltime,
    ).toBe(true)

    // Push gating: disabled macro var, non-relevant files, single vs multi-commit Version Packages
    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: '',
          BEFORE_SHA: 'aaaaaaaa',
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit({
          changedFiles: () => ['packages/router-core/src/router.ts'],
        }),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: 'true',
          BEFORE_SHA: 'aaaaaaaa',
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit({
          changedFiles: () => ['packages/router-core/tests/router.test.ts'],
        }),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: 'true',
          BEFORE_SHA: 'aaaaaaaa',
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit({
          changedFiles: () => [
            'packages/router-core/package.json',
            'packages/router-core/CHANGELOG.md',
          ],
          headSubject: () => 'ci: Version Packages (#9100)',
        }),
      ).runWalltime,
    ).toBe(false)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: 'true',
          BEFORE_SHA: 'aaaaaaaa',
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit({
          changedFiles: () => [
            'packages/router-core/package.json',
            'packages/router-core/CHANGELOG.md',
          ],
          commitCount: () => 2,
          headSubject: () => 'ci: Version Packages (#9100)',
        }),
      ).runWalltime,
    ).toBe(true)

    expect(
      evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: 'true',
          BEFORE_SHA: 'aaaaaaaa',
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit({
          changedFiles: () => [
            'packages/router-core/package.json',
            'pnpm-lock.yaml',
          ],
          headSubject: () => 'ci: Version Packages (#9100)',
        }),
      ).runWalltime,
    ).toBe(true)

    // Fail-open cases: zero SHA, invalid option-like SHA, git command failure
    for (const beforeSha of [
      '0000000000000000000000000000000000000000',
      '--output=evil',
    ]) {
      const failOpen = evaluateWalltimeGate(
        {
          EVENT_NAME: 'push',
          CODSPEED_MACRO_ENABLED: 'true',
          BEFORE_SHA: beforeSha,
          AFTER_SHA: 'bbbbbbbb',
        },
        stubGit(),
      )
      expect(failOpen.runWalltime).toBe(true)
      expect(failOpen.warning).toBeTruthy()
    }

    const gitCrash = evaluateWalltimeGate(
      {
        EVENT_NAME: 'push',
        CODSPEED_MACRO_ENABLED: 'true',
        BEFORE_SHA: 'aaaaaaaa',
        AFTER_SHA: 'bbbbbbbb',
      },
      stubGit({
        changedFiles: () => {
          throw new Error('git diff failed')
        },
      }),
    )
    expect(gitCrash.runWalltime).toBe(true)
    expect(gitCrash.warning).toContain('git diff failed')
  })
})
