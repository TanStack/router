import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { setImmediate, setTimeout as sleep } from 'node:timers/promises'
import type { TestContext } from 'node:test'

const cli = resolve(import.meta.dirname, '../with-machine.ts')
const cpu = resolve(import.meta.dirname, '../local-cpu.mjs')
const machine = new URL('../machine.ts', import.meta.url).href
const node = process.execPath
const hold = `console.log('ready'); process.stdin.resume()`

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

test('waiters keep their own deadlines and report changes, not every poll', async (t) => {
  const { home } = fixture(t)
  t.mock.method(os, 'homedir', () => home)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  t.mock.method(process.hrtime, 'bigint', () => BigInt(Date.now()) * 1_000_000n)
  // The lock imports setTimeout by name from node:timers/promises.
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.reset()
    syncBuiltinESMExports()
  })
  const { acquireLock } = await import('../machine.ts')
  const messages: Array<string> = []
  t.mock.method(console, 'error', (message: string) => {
    if (message.includes('--lock-timeout 2 min')) {
      messages.push(message)
    }
  })
  async function advance(ms: number) {
    t.mock.timers.tick(ms)
    await setImmediate()
  }

  const first = await acquireLock('router-core')
  first.progress('build')
  await advance(3000)
  const install = acquireLock('install')
  await advance(1000)
  const ssr = acquireLock('ssr')
  await advance(1000)
  const waiter = acquireLock('memory', 120_000)
  await advance(1000)
  first.progress('measure')
  await advance(14_000)
  first.progress('replica 2')
  await advance(1000)
  first.release()
  await advance(1000)
  const second = await install
  await advance(59_000)
  await advance(1000)
  second.release()
  await advance(1000)
  const last = await ssr
  last.progress('checking CPU before build')
  t.mock.timers.tick(42_000)
  await assert.rejects(
    waiter,
    /ssr .*checking CPU before build.*still holds the benchmark lock.*waited 120s.*--lock-timeout 2 min/,
  )
  const shortWait = acquireLock('build', 600)
  last.release()
  await advance(500)
  t.mock.timers.tick(100)
  const next = await shortWait
  next.release()

  assert.equal(messages.length, 5)
  assert.match(
    messages[0]!,
    /router-core .*pid \d+.*build.*held 5s.*waited 0s.*--lock-timeout 2 min/,
  )
  assert.match(messages[1]!, /router-core .*measure.*waited 15s/)
  assert.match(messages[2]!, /install .*waited 17s/)
  assert.match(messages[3]!, /install .*waited 77s/)
  assert.match(messages[4]!, /ssr .*waited 78s/)
})

async function probeHandoff(t: TestContext, limit: string, pauseMs: number) {
  const { start, run } = fixture(t)
  const owner = start(cli, 'build', '--', node, '-e', hold)
  await once(owner.child.stdout, 'data')
  const older = start(cli, 'memory', '--lock-timeout', limit, '--', node, '-v')
  await once(older.child.stderr, 'data')
  // Keep the gap between the owner's release and the next poll deterministic.
  older.child.kill('SIGSTOP')
  try {
    await sleep(pauseMs)
    owner.child.stdin.end()
    assert.equal((await owner.done)[0], 0)
    const attempt = run(cli, 'install', '--lock-timeout', '0', '--', node, '-v')
    return { attempt, older }
  } finally {
    older.child.kill('SIGCONT')
  }
}

test('new checkouts cannot jump ahead between polls', async (t) => {
  const { attempt, older } = await probeHandoff(t, '10', 0)
  assert.equal(attempt.status, 1, attempt.stderr)
  assert.match(
    attempt.stderr,
    new RegExp(`pid ${older.child.pid}.*--lock-timeout 0 min`),
  )
  assert.equal((await older.done)[0], 0)
})

test('a suspended waiter loses its turn on timeout', async (t) => {
  const { attempt, older } = await probeHandoff(t, '0.01', 600)
  assert.equal(attempt.status, 0, attempt.stderr)
  assert.equal((await older.done)[0], 1)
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
      hold,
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
  await once(winner.child.stdout, 'data')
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
  const { start, run, status } = fixture(t)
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
  const next = run(cli, 'build', '--lock-timeout', '0', '--', node, '-v')
  assert.equal(next.status, 0, next.stderr)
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
