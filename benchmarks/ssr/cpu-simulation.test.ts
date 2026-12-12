import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { benchName, cpuSimulationExecArgv } from '../cpu-simulation'
import { checkBenchNames, validateBenchSource } from '../check-bench-names.mjs'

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
