import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

// Worktrees and agent shells can have different working and temporary directories.
const lock = path.join(
  os.homedir(),
  '.cache',
  'tanstack-router',
  'benchmark.lock',
)
const waiters = `${lock}.waiters`

interface Owner {
  pid: number
  started: number
  workload: string
  revision: string | null
  progress?: string
  group?: number
}

export function alive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EPERM') {
      return true
    }
    if (code === 'ESRCH') {
      return false
    }
    throw error
  }
}

function readOwner() {
  try {
    const [id] = fs.readdirSync(lock)
    if (id) {
      const owner: Owner = JSON.parse(
        fs.readFileSync(path.join(lock, id), 'utf8'),
      )
      const running = alive(owner.pid) || (owner.group && alive(-owner.group))
      return { id, owner, running }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }
  return undefined
}

function elapsedSeconds(started: number) {
  return Math.floor((Date.now() - started) / 1000)
}

export async function machineStatus() {
  const cpuBusy = await sampleBusy(250)
  const current = readOwner()
  if (!current) {
    return { state: 'idle', cpuBusy }
  }
  const { pid, workload, revision, started, progress } = current.owner
  return {
    state: current.running ? 'running' : 'stale',
    pid,
    workload,
    revision,
    progress,
    elapsedSeconds: elapsedSeconds(started),
    cpuBusy,
  }
}

// Never unlink by a shared name: another waiter may already have replaced
// the dead owner. rmdir can only remove an empty directory.
function release(id: string) {
  fs.rmSync(path.join(lock, id), { force: true })
  try {
    fs.rmdirSync(lock)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT' && code !== 'ENOTEMPTY' && code !== 'EEXIST') {
      throw error
    }
  }
}

function earlierWaiter(ticket: string, now: number) {
  for (const entry of fs.readdirSync(waiters).sort()) {
    if (entry >= ticket) {
      break
    }
    const [, processId, deadline] = entry.split('-')
    const pid = Number(processId)
    if (!alive(pid)) {
      fs.rmSync(path.join(waiters, entry), { recursive: true, force: true })
    } else if (Number(deadline) > now) {
      return pid
    }
  }
  return undefined
}

export async function acquireLock(workload: string, timeoutMs = 600_000) {
  // Unlike performance.now(), the monotonic clock is shared across processes.
  const arrival = process.hrtime.bigint()
  const start = Number(arrival) / 1e6
  const deadline = start + timeoutMs
  const id = crypto.randomUUID()
  const { status, stdout } = spawnSync(
    'git',
    ['rev-parse', '--verify', 'HEAD'],
    {
      encoding: 'utf8',
    },
  )
  const owner: Owner = {
    pid: process.pid,
    started: Date.now(),
    workload,
    revision: status === 0 ? stdout.trim() : null,
  }
  // The staging directory doubles as a sortable, uniquely owned queue entry.
  const order = arrival.toString().padStart(20, '0')
  const ticket = `${order}-${process.pid}-${deadline}-${id}`
  const staging = path.join(waiters, ticket)
  fs.mkdirSync(staging, { recursive: true, mode: 0o700 })
  let reported: { id: string; progress?: string; at: number } | undefined
  try {
    for (;;) {
      const current = readOwner()
      if (current && !current.running) {
        release(current.id)
        continue
      }
      if (current && current.id === process.env.TSR_BENCHMARK_OWNER) {
        return { release() {}, progress() {}, id: current.id, nested: true }
      }
      const now = Number(process.hrtime.bigint()) / 1e6
      const remaining = deadline - now
      const timing = `waited ${Math.floor((now - start) / 1000)}s, --lock-timeout ${timeoutMs / 60_000} min`
      const ahead = !current && earlierWaiter(ticket, now)
      if (!current && !ahead) {
        if (timeoutMs > 0 && remaining <= 0) {
          throw new Error(`Benchmark lock timeout (${timing})`)
        }
        // Only the atomic rename grants ownership, including when racing
        // a checkout that doesn't know about the queue.
        owner.started = Date.now()
        fs.writeFileSync(path.join(staging, id), JSON.stringify(owner))
        try {
          fs.renameSync(staging, lock)
          break
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code
          if (code !== 'ENOTEMPTY' && code !== 'EEXIST') {
            throw error
          }
          continue
        }
      }
      const holder = current?.owner
      const blocker = current?.id ?? `waiter-${ahead}`
      if (
        remaining <= 0 ||
        reported?.id !== blocker ||
        now - reported.at >=
          (reported.progress === holder?.progress ? 60_000 : 15_000)
      ) {
        const phase = holder?.progress ? `, ${holder.progress}` : ''
        const label = holder
          ? `${holder.workload} (pid ${holder.pid}${phase}, held ${elapsedSeconds(holder.started)}s)`
          : `earlier waiter (pid ${ahead})`
        if (remaining <= 0) {
          const reason = holder ? 'still holds' : 'is ahead in line for'
          throw new Error(`${label} ${reason} the benchmark lock (${timing})`)
        }
        console.error(`Waiting for ${label} to finish (${timing})…`)
        reported = { id: blocker, progress: holder?.progress, at: now }
      }
      // Even a subsecond timeout should get a poll before its deadline.
      await sleep(Math.min(1000, timeoutMs / 2, remaining))
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
  }
  const update = `${lock}.${id}`
  return {
    id,
    nested: false,
    release: () => release(id),
    progress(progress: string, group?: number) {
      fs.writeFileSync(update, JSON.stringify({ ...owner, progress, group }), {
        mode: 0o600,
      })
      fs.renameSync(update, path.join(lock, id))
    },
  }
}

/** A negative target stops the whole group, including workers whose parent exited first. */
export async function stopJob(
  target: number,
  signal: NodeJS.Signals = 'SIGTERM',
) {
  for (const next of [signal, 'SIGKILL'] as const) {
    try {
      process.kill(target, next)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
        return
      }
      throw error
    }
    const deadline = performance.now() + 2000
    while (performance.now() < deadline) {
      if (!alive(target)) {
        return
      }
      await sleep(25)
    }
  }
}

/** CPU load is too high or unavailable for reliable measurements (exit code 4). */
export class BusyMachineError extends Error {}

/** Cumulative CPU time over all cores (ms), for busy-fraction deltas. */
export function cpuTimes() {
  const cpus = os.cpus()
  if (!cpus.length) {
    throw new BusyMachineError(
      'CPU counters unavailable. Check that os.cpus() reports CPU times on this host.',
    )
  }
  let busy = 0
  let total = 0
  for (const { times } of cpus) {
    const work = times.user + times.nice + times.sys + times.irq
    busy += work
    total += work + times.idle
  }
  return { busy, total }
}

/** Share of all CPU cores that was busy between two `cpuTimes()` snapshots. */
export function busyBetween(
  from: ReturnType<typeof cpuTimes>,
  to: ReturnType<typeof cpuTimes>,
) {
  const total = to.total - from.total
  const busy = to.busy - from.busy
  if (!Number.isFinite(total) || total <= 0 || !(busy >= 0 && busy <= total)) {
    throw new BusyMachineError(
      'Invalid CPU sample. Check that os.cpus() counters advance on this host and retry.',
    )
  }
  return busy / total
}

async function sampleBusy(ms: number, signal?: AbortSignal) {
  const from = cpuTimes()
  await sleep(ms, undefined, { signal })
  return busyBetween(from, cpuTimes())
}

export async function waitForQuietMachine(options: {
  maxBusy: number
  graceSeconds: number
  allowLoad: boolean
  label: string
  signal?: AbortSignal
}) {
  const deadline = performance.now() + options.graceSeconds * 1000
  let announced = false
  for (;;) {
    const busy = await sampleBusy(1000, options.signal)
    if (busy <= options.maxBusy || options.allowLoad) {
      return busy
    }
    if (performance.now() >= deadline) {
      throw new BusyMachineError(
        `The CPUs are ${Math.round(busy * 100)}% busy (limit ${Math.round(options.maxBusy * 100)}%, load average ${os.loadavg()[0]!.toFixed(1)} on ${os.cpus().length} cores) ${options.label}. Measurements would be noise; retry when the machine is quieter, raise --max-busy, or pass --allow-load to measure anyway.`,
      )
    }
    if (!announced) {
      console.error(
        `Waiting for the CPUs to calm down (${Math.round(busy * 100)}% busy, limit ${Math.round(options.maxBusy * 100)}%) ${options.label}…`,
      )
      announced = true
    }
    await sleep(
      Math.min(4000, Math.max(0, deadline - performance.now())),
      undefined,
      {
        signal: options.signal,
      },
    )
  }
}
