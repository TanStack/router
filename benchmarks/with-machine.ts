import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants } from 'node:os'
import { parseArgs } from 'node:util'
import {
  BusyMachineError,
  acquireLock,
  machineStatus,
  stopJob,
  waitForQuietMachine,
} from './machine.ts'

interface Job {
  phase: string
  command: string
  args: Array<string>
  cwd?: string
  env?: NodeJS.ProcessEnv
  inheritEnv?: boolean
  stdout?: number
}

interface LoadOptions {
  'max-busy'?: string
  'load-wait'?: string
  'allow-load'?: boolean
  onBusy?: (busy: number) => void
}

function number(
  value: string | undefined,
  fallback: number,
  min = 0,
  max = Infinity,
) {
  const parsed = Number(value ?? fallback)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`Expected a number between ${min} and ${max}, got ${value}`)
  }
  return parsed
}

export async function runJobs(
  workload: string,
  jobs: Array<Job>,
  lockTimeout?: string,
  load?: LoadOptions,
) {
  const ci =
    process.env.CI &&
    process.env.CI !== 'false' &&
    !process.env.TSR_BENCHMARK_OWNER
  const timeout = number(lockTimeout, 10) * 60_000
  const controller = new AbortController()
  const gate = load && {
    maxBusy: number(load['max-busy'], 50, 1, 100) / 100,
    graceSeconds: number(load['load-wait'], 120),
    allowLoad: load['allow-load'] ?? false,
    signal: controller.signal,
  }
  const lock = ci ? undefined : await acquireLock(workload, timeout)
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  let interrupted: NodeJS.Signals | undefined
  function interrupt(signal: NodeJS.Signals) {
    interrupted ??= signal
    controller.abort()
  }
  for (const signal of signals) {
    process.on(signal, interrupt)
  }
  try {
    for (const job of jobs) {
      if (lock && gate) {
        const label = `before ${job.phase}`
        lock.progress(`checking CPU ${label}`)
        const busy = await waitForQuietMachine({ ...gate, label })
        load?.onBusy?.(busy)
        console.error(`CPU ${Math.round(busy * 100)}% busy ${label}`)
      }
      // Only the outer wrapper starts a group. Its final SIGKILL must also
      // reach nested workers that ignore the first signal.
      const detached = !lock?.nested
      const child = spawn(job.command, job.args, {
        cwd: job.cwd,
        env: {
          ...(job.inheritEnv !== false && process.env),
          ...job.env,
          ...(lock && { TSR_BENCHMARK_OWNER: lock.id }),
        },
        stdio: ['inherit', job.stdout ?? 'inherit', 'inherit'],
        detached,
      })
      try {
        lock?.progress(job.phase, child.pid)
        await once(child, 'exit', { signal: controller.signal })
      } finally {
        if (child.pid) {
          await stopJob(detached ? -child.pid : child.pid, interrupted)
        }
      }
      if (interrupted) {
        return 128 + constants.signals[interrupted]
      }
      if (child.signalCode) {
        return 128 + constants.signals[child.signalCode]
      }
      if (child.exitCode !== 0) {
        return child.exitCode ?? 1
      }
    }
    return 0
  } catch (error) {
    if (interrupted && error instanceof Error && error.name === 'AbortError') {
      return 128 + constants.signals[interrupted]
    }
    throw error
  } finally {
    for (const signal of signals) {
      process.off(signal, interrupt)
    }
    lock?.release()
  }
}

export async function main(fn: () => Promise<number>) {
  try {
    process.exitCode = await fn()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = error instanceof BusyMachineError ? 4 : 1
  }
}

if (import.meta.main) {
  await main(async () => {
    const { values, positionals } = parseArgs({
      options: { 'lock-timeout': { type: 'string' } },
      allowPositionals: true,
    })
    const [workload, command, ...args] = positionals
    if (workload === 'status' && !command) {
      console.log(JSON.stringify(await machineStatus()))
      return 0
    }
    if (
      !workload ||
      !['bundle-size', 'memory', 'install', 'build'].includes(workload) ||
      !command
    ) {
      console.error(
        'Usage: node benchmarks/with-machine.ts status | <bundle-size|memory|install|build> [--lock-timeout minutes] -- command [args...]',
      )
      return 2
    }
    return runJobs(
      workload,
      [{ phase: 'running', command, args }],
      values['lock-timeout'],
    )
  })
}
