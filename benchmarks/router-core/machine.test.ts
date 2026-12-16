import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { TestContext } from 'node:test'

const cli = resolve(import.meta.dirname, '../with-machine.ts')
const cpu = resolve(import.meta.dirname, '../local-cpu.mjs')
const machine = new URL('../machine.ts', import.meta.url).href
const node = process.execPath

function fixture(t: TestContext) {
  const home = fs.mkdtempSync(join(os.tmpdir(), 'benchmark-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  function options() {
    const cwd = fs.mkdtempSync(join(home, 'checkout-'))
    return {
      cwd,
      env: {
        ...process.env,
        HOME: home,
        TMPDIR: cwd,
        CI: '',
        TSR_BENCHMARK_OWNER: '',
      },
      timeout: 15_000,
    }
  }
  function start(...args: Array<string>) {
    const child = spawn(node, args, options())
    const done = once(child, 'close')
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill()
      }
      await done
    })
    return { child, done }
  }
  function run(...args: Array<string>) {
    return spawnSync(node, args, { ...options(), encoding: 'utf8' })
  }
  function status() {
    const result = run(cli, 'status')
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  return { home, start, run, status }
}

test('waits report changes, not every poll, and time out on the current holder', async (t) => {
  const { home } = fixture(t)
  t.mock.method(os, 'homedir', () => home)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  t.mock.method(performance, 'now', () => Date.now())
  // The lock imports setTimeout by name from node:timers/promises.
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.reset()
    syncBuiltinESMExports()
  })
  const { acquireLock } = await import('../machine.ts')
  const messages: Array<string> = []
  t.mock.method(console, 'error', (message: string) => messages.push(message))
  async function advance(ms: number) {
    t.mock.timers.tick(ms)
    await setImmediate()
  }

  const first = await acquireLock('router-core')
  first.progress('build')
  await advance(5000)
  const waiter = acquireLock('memory', 120_000)
  await advance(1000)
  first.progress('measure')
  await advance(14_000)
  first.progress('replica 2')
  await advance(1000)
  first.release()
  const second = await acquireLock('install')
  second.progress('running')
  await advance(1000)
  await advance(60_000)
  second.release()
  const last = await acquireLock('ssr')
  last.progress('checking CPU before build')
  t.mock.timers.tick(43_000)
  await assert.rejects(
    waiter,
    /ssr .*checking CPU before build.*still holds the benchmark lock.*waited 120s.*--lock-timeout 2 min/,
  )
  last.release()

  assert.equal(messages.length, 4)
  assert.match(
    messages[0]!,
    /router-core .*pid \d+.*build.*held 5s.*waited 0s.*--lock-timeout 2 min/,
  )
  assert.match(messages[1]!, /router-core .*measure.*waited 15s/)
  assert.match(messages[2]!, /install .*running.*waited 17s/)
  assert.match(messages[3]!, /install .*running.*waited 77s/)
})

test('only one checkout can replace a stale owner; status never takes the lock', async (t) => {
  const { home, start, run, status } = fixture(t)
  assert.equal(status().state, 'idle')
  assert.equal(fs.existsSync(join(home, '.cache')), false)
  const abandoned = run(
    '--input-type=module',
    '-e',
    `import { acquireLock } from '${machine}'; await acquireLock('browser-nav:run')`,
  )
  assert.equal(abandoned.status, 0, abandoned.stderr)
  assert.equal(status().state, 'stale')
  assert.equal(status().state, 'stale')

  const contenders = ['install', 'memory'].map((workload) =>
    start(
      cli,
      workload,
      '--lock-timeout',
      '0',
      '--',
      node,
      '-e',
      `console.log('ready'); process.stdin.resume()`,
      'private-argument',
    ),
  )
  const loser = await Promise.race(
    contenders.map(async (job) => {
      const [code] = await job.done
      assert.equal(code, 1)
      return job
    }),
  )
  const winner = contenders.find((job) => job !== loser)!
  const current = status()
  assert.equal(current.state, 'running')
  assert.equal(current.pid, winner.child.pid)
  assert.equal(current.progress, 'running')
  assert.ok(current.elapsedSeconds >= 0)
  assert.ok(current.cpuBusy >= 0 && current.cpuBusy <= 1)
  assert.doesNotMatch(JSON.stringify(current), /private-argument/)
  const blocked = run(cpu, 'router-core', '--lock-timeout', '0')
  assert.equal(blocked.status, 1)
  assert.match(
    blocked.stderr,
    /running.*still holds the benchmark lock.*--lock-timeout 0 min/,
  )
  assert.doesNotMatch(blocked.stderr, /private-argument/)
  const waiter = start(cli, 'build', '--', node, '-e', 'process.exit(9)')
  const [message] = await once(waiter.child.stderr, 'data')
  assert.match(String(message), /Waiting for/)
  assert.doesNotMatch(String(message), /private-argument/)
  winner.child.stdin.end()
  assert.equal((await winner.done)[0], 0)
  assert.equal((await waiter.done)[0], 9)
  assert.equal(status().state, 'idle')
})

test('cancelling a waiter leaves the owner intact; cancelling the owner stops its workers', async (t) => {
  const { start, status } = fixture(t)
  const owner = start(
    cli,
    'build',
    '--',
    node,
    cli,
    'memory',
    '--',
    node,
    '-e',
    `
    const worker = require('node:child_process').spawn(process.execPath, ['-e',
      "process.on('SIGTERM', () => {}); console.log(String(process.pid)); setInterval(() => {}, 1000)"], { stdio: 'inherit' })
  `,
  )
  const [line] = await once(
    createInterface({ input: owner.child.stdout }),
    'line',
  )
  const worker = Number(line)
  assert.ok(Number.isInteger(worker) && worker > 0)
  process.kill(worker, 0)
  const waiter = start(cli, 'install', '--', node, '-e', 'process.exit(0)')
  await once(waiter.child.stderr, 'data')
  waiter.child.kill('SIGINT')
  await waiter.done
  assert.equal(status().pid, owner.child.pid)
  owner.child.kill('SIGTERM')
  assert.equal((await owner.done)[0], 143)
  assert.throws(() => process.kill(worker, 0), { code: 'ESRCH' })
  assert.equal(status().state, 'idle')
})

test('nested wrappers pass literal arguments, exit codes and spawn failures through', (t) => {
  const { run, status } = fixture(t)
  const args = ['a b', '$(echo shell)', '--lock-timeout', '', 'a|b']
  const result = run(
    cli,
    'build',
    '--',
    node,
    cli,
    'memory',
    '--lock-timeout',
    '0',
    '--',
    node,
    '-e',
    `console.log(JSON.stringify(process.argv.slice(1))); process.exitCode = 7`,
    '--',
    ...args,
  )
  assert.equal(result.status, 7, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), args)
  const missing = run(cli, 'install', '--', './missing-command')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /ENOENT/)
  assert.equal(status().state, 'idle')
})

function cpuSample(reading: string) {
  const mock = `import os from 'node:os'
    let ticks = 0
    os.cpus = () => ${reading}`
  return ['--import', `data:text/javascript,${encodeURIComponent(mock)}`]
}

test('the CPU gate rejects missing counters even with --allow-load', (t) => {
  const { run, status } = fixture(t)
  const result = run(...cpuSample('[]'), cpu, 'router-core', '--allow-load')
  assert.equal(result.status, 4, result.stderr)
  assert.match(result.stderr, /CPU.*os\.cpus/)
  assert.equal(status().state, 'idle')
})

test('status distinguishes stalled CPU counters from genuine idle time', (t) => {
  const { run } = fixture(t)
  const sample = (idle: string) =>
    run(
      ...cpuSample(
        `[{ times: { user: 1, nice: 0, sys: 0, irq: 0, idle: ${idle} } }]`,
      ),
      cli,
      'status',
    )
  const stalled = sample('1')
  assert.equal(stalled.status, 4, stalled.stderr)
  assert.match(stalled.stderr, /CPU.*os\.cpus/)
  const idle = sample('++ticks')
  assert.equal(idle.status, 0, idle.stderr)
  assert.equal(JSON.parse(idle.stdout).cpuBusy, 0)
})

test('the CPU gate rejects sustained load before starting a build and releases the lock', (t) => {
  const { run, status } = fixture(t)
  const args = [
    ...cpuSample(
      '[{ times: { user: ++ticks, nice: 0, sys: 0, irq: 0, idle: 0 } }]',
    ),
    cpu,
    'router-core',
    '--load-wait',
    '0',
  ]
  const busy = run(...args)
  assert.equal(busy.status, 4, busy.stderr)
  assert.match(busy.stderr, /100% busy.*before build/)
  assert.equal(status().state, 'idle')
  const allowed = run(...args, '--allow-load')
  assert.equal(allowed.status, 1)
  assert.match(allowed.stderr, /spawn node_modules\/\.bin\/nx ENOENT/)
})
