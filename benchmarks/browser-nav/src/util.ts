import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const harnessRoot = fileURLToPath(new URL('..', import.meta.url))
export const repoRoot = path.resolve(harnessRoot, '../..')
export const cacheDir = path.join(harnessRoot, '.cache')
export const resultsDir = path.join(harnessRoot, 'results')

/** Errors in the command line itself (exit code 2). */
export class UsageError extends Error {}

/** The machine is too busy to measure reliably (exit code 4). */
export class BusyMachineError extends Error {}

export function log(message: string) {
  process.stderr.write(`${message}\n`)
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function sha256(data: string | Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

export function git(args: Array<string>) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 256 * 1024 * 1024,
  }).trim()
}

/** Runs a command, keeping the tail of its output for the error message. */
export function exec(
  command: string,
  args: Array<string>,
  options: { cwd: string; env?: Record<string, string> },
): Promise<void> {
  return new Promise((resolve, reject) => {
    // Own process group, so cleanup can stop the command and its children.
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    })
    const stop = onCleanup(() => {
      if (child.pid !== undefined && child.exitCode === null) {
        process.kill(-child.pid, 'SIGTERM')
      }
    })
    let output = ''
    const keep = (data: Buffer) => {
      output = (output + data.toString()).slice(-8192)
    }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    child.on('error', reject)
    child.on('close', (code) => {
      stop()
      if (code === 0) {
        resolve()
      } else {
        reject(
          new Error(
            `${command} ${args.join(' ')} failed in ${options.cwd} (exit ${code})\n${output}`,
          ),
        )
      }
    })
  })
}

const cleanups = new Set<() => unknown>()
let cleaning: Promise<void> | undefined

/** Registers work that must run on every exit path; returns an unregister function. */
export function onCleanup(fn: () => unknown) {
  cleanups.add(fn)
  return () => {
    cleanups.delete(fn)
  }
}

/** Runs registered cleanups once, newest first; concurrent callers share the run. */
export function runCleanups() {
  cleaning ??= (async () => {
    for (const fn of [...cleanups].reverse()) {
      cleanups.delete(fn)
      try {
        await fn()
      } catch (error) {
        log(`cleanup failed: ${(error as Error).message}`)
      }
    }
  })()
  return cleaning
}

const lockFile = path.join(os.tmpdir(), 'tanstack-router-browser-nav.lock')

function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function readOwner() {
  try {
    return fs.readFileSync(lockFile, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

/** Serializes measuring commands on this machine, so concurrent runs cannot skew each other. */
export async function acquireLock(timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  let announced = false
  // The lock appears with its owner already written (link is atomic), so a
  // crash can never leave an empty lock behind.
  const mine = `${lockFile}.${process.pid}`
  fs.writeFileSync(mine, String(process.pid))
  onCleanup(() => fs.rmSync(mine, { force: true }))
  try {
    for (;;) {
      try {
        fs.linkSync(mine, lockFile)
        onCleanup(() => {
          if (readOwner() === String(process.pid)) {
            fs.rmSync(lockFile, { force: true })
          }
        })
        return
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw error
        }
      }
      const owner = readOwner()
      if (owner === undefined) {
        continue
      }
      const pid = Number(owner)
      if (!(Number.isInteger(pid) && pid > 0 && isAlive(pid))) {
        takeOver(owner)
        continue
      }
      if (Date.now() > deadline) {
        throw new Error(
          `Another browser-nav benchmark (pid ${owner}) still holds ${lockFile}`,
        )
      }
      if (!announced) {
        log(
          `Waiting for another browser-nav benchmark (pid ${owner}) to finish…`,
        )
        announced = true
      }
      await sleep(2000)
    }
  } finally {
    fs.rmSync(mine, { force: true })
  }
}

/** Removes a dead owner's lock; gives it back if another waiter already replaced it. */
function takeOver(deadOwner: string) {
  const stale = `${lockFile}.stale-${process.pid}`
  try {
    fs.renameSync(lockFile, stale)
    if (fs.readFileSync(stale, 'utf8') !== deadOwner) {
      fs.linkSync(stale, lockFile)
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT' && code !== 'EEXIST') {
      throw error
    }
  } finally {
    fs.rmSync(stale, { force: true })
  }
}

/** Short hash of the lockfile and Node major, so dependency or toolchain changes rebuild cached trees. */
export function toolchainKey() {
  const lock = fs.readFileSync(path.join(repoRoot, 'pnpm-lock.yaml'))
  return sha256(
    Buffer.concat([lock, Buffer.from(process.versions.node.split('.')[0]!)]),
  ).slice(0, 10)
}

/** Cumulative CPU time over all cores (ms), for busy-fraction deltas. */
export function cpuTimes() {
  let busy = 0
  let total = 0
  for (const { times } of os.cpus()) {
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
  return total > 0 ? (to.busy - from.busy) / total : 0
}

/** Samples how busy the machine's CPUs are, as a fraction of all cores. */
export async function sampleBusy(ms = 1000) {
  const from = cpuTimes()
  await sleep(ms)
  return busyBetween(from, cpuTimes())
}

/**
 * Waits until other work leaves at least half of the CPUs idle (by default),
 * so a measurement does not compete with builds or other benchmarks. Throws
 * BusyMachineError when the machine stays busy for the whole grace period.
 */
export async function waitForQuietMachine(options: {
  maxBusy: number
  graceSeconds: number
  allowLoad: boolean
  label: string
}) {
  const deadline = Date.now() + options.graceSeconds * 1000
  let announced = false
  for (;;) {
    const busy = await sampleBusy(1000)
    if (busy <= options.maxBusy || options.allowLoad) {
      return busy
    }
    if (Date.now() > deadline) {
      throw new BusyMachineError(
        `The CPUs are ${Math.round(busy * 100)}% busy (limit ${Math.round(options.maxBusy * 100)}%, load average ${os.loadavg()[0]!.toFixed(1)} on ${os.cpus().length} cores) ${options.label}. Measurements would be noise; retry when the machine is quieter, raise --max-busy, or pass --allow-load to measure anyway.`,
      )
    }
    if (!announced) {
      log(
        `Waiting for the CPUs to calm down (${Math.round(busy * 100)}% busy, limit ${Math.round(options.maxBusy * 100)}%) ${options.label}…`,
      )
      announced = true
    }
    await sleep(Math.min(4000, Math.max(0, deadline - Date.now())))
  }
}
