import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vitest/node'
import {
  benchLifecycle,
  cpuBenchmark,
  cpuSimulationExecArgv,
} from '../cpu-simulation.ts'

const scenario = { before() {}, after() {} }

test('only instrumented walltime runs start a separate series', (t) => {
  t.mock.property(process, 'env', { ...process.env })

  for (const suite of ['router-core', 'ssr'] as const) {
    const name = suite === 'ssr' ? 'ssr request loop (react)' : 'matchRoutes'
    const register = () => cpuBenchmark(suite, name, () => Promise.resolve())
    delete process.env.CODSPEED_ENV
    process.env.CODSPEED_RUNNER_MODE = 'walltime'
    const local = register()
    assert.equal(local.label, name)
    assert.deepEqual(cpuSimulationExecArgv(), [])

    process.env.CODSPEED_ENV = 'true'
    process.env.CODSPEED_RUNNER_MODE = 'simulation'
    assert.equal(register().label, name)
    assert.deepEqual(register().options, local.options)

    process.env.CODSPEED_RUNNER_MODE = 'walltime'
    const { label, options } = register()
    assert.equal(label, `${name} [walltime]`)
    assert.equal(options.throws, true)
    assert.equal(options.time, suite === 'ssr' ? 3_500 : 1_500)
    assert.deepEqual(cpuSimulationExecArgv(), [
      '--invocation-count-for-turbofan=1000',
    ])
  }
})

test('CodSpeed awaits SSR loops without making synchronous core work async', async () => {
  const sync = () => {}
  const navigate = async () => {}
  assert.equal(cpuBenchmark('router-core', 'match', sync).fn, sync)
  assert.equal(cpuBenchmark('router-core', 'navigate', navigate).fn, navigate)

  const failure = new Error('request failed')
  const { fn } = cpuBenchmark('ssr', 'requests', () => Promise.reject(failure))
  assert.equal(fn.constructor.name, 'AsyncFunction')
  await assert.rejects(async () => fn(), failure)
})

test('analysis isolates each invocation; sampling reuses an app per phase', (t) => {
  t.mock.property(process, 'env', { ...process.env, CODSPEED_ENV: 'true' })
  for (const mode of ['simulation', 'instrumentation', 'memory']) {
    process.env.CODSPEED_RUNNER_MODE = mode
    assert.deepEqual(benchLifecycle(scenario), {
      beforeEach: scenario.before,
      afterEach: scenario.after,
    })
    assert.deepEqual(
      cpuSimulationExecArgv(),
      mode === 'memory'
        ? []
        : [
            `--import=${new URL('../finish-gc.mjs', import.meta.url).href}`,
            '--no-predictable-gc-schedule',
            '--heap-growing-percent=30',
            '--min-semi-space-size=64',
            '--max-semi-space-size=64',
            '--initial-old-space-size=512',
            '--invocation-count-for-feedback-allocation=4',
            '--memory-pool-timeout=0',
          ],
    )
  }

  process.env.CODSPEED_RUNNER_MODE = 'walltime'
  assert.deepEqual(benchLifecycle(scenario), {
    beforeAll: scenario.before,
    afterAll: scenario.after,
  })
})

test('the garbage collection flags win over the ones of CodSpeed', async (t) => {
  t.mock.property(process, 'env', {
    ...process.env,
    VITEST: 'true',
    WITH_INSTRUMENTATION: '1',
    CODSPEED_ENV: 'true',
    CODSPEED_RUNNER_MODE: 'simulation',
  })
  const config = await resolveConfig({
    config: fileURLToPath(new URL('./vitest.config.ts', import.meta.url)),
  })
  assert.deepEqual(
    config.test!.execArgv!.filter((flag) => flag.includes('gc-schedule')),
    ['--predictable-gc-schedule', '--no-predictable-gc-schedule'],
  )
})
