/**
 * Runs an ES module program in a child Node process that never outlives the
 * test worker: killed after `timeout` (the error names the last step marked
 * with `runNodeStep`), and by a watchdog thread once its parent is gone.
 */
import { execFile } from 'node:child_process'

/**
 * A wait of the harness that ran out of time: not the outcome it waited for.
 * Hosts let it through (`settleTimeoutIn`), so a row expecting a failure
 * cannot pass on something that never settled.
 */
export class SettleTimeout extends Error {
  override name = 'SettleTimeout'
}

/**
 * The `SettleTimeout` that `error` is or carries (`cause`, Rolldown's
 * `errors`, webpack's `error`, esbuild's `errors[].detail`).
 */
export function settleTimeoutIn(
  error: unknown,
  seen = new Set<unknown>(),
): SettleTimeout | undefined {
  if (error instanceof SettleTimeout) {
    return error
  }
  // (an error may be among its own causes)
  seen.add(error)
  const {
    cause,
    error: inner,
    detail,
    errors,
  } = (error as Record<string, unknown> | null | undefined) ?? {}
  return [cause, inner, detail, ...(Array.isArray(errors) ? errors : [])]
    .filter((wrapped) => typeof wrapped === 'object' && !seen.has(wrapped))
    .map((wrapped) => settleTimeoutIn(wrapped, seen))
    .find((found) => found !== undefined)
}

export interface RunNodeOptions {
  /** Node options placed before the program (e.g. `--enable-source-maps`). */
  nodeArgs?: Array<string>
  cwd?: string
  env?: NodeJS.ProcessEnv
  /** Default 25 000 ms: below the tiers' `testTimeout`, so a stuck run fails with what it waited for. */
  timeout?: number
}

export interface RunNodeResult {
  stdout: string
}

/** The error a failed run rejects with. */
export interface RunNodeError extends Error {
  stdout: string
  stderr: string
}

/** The global (`Symbol.for`) of the child's step marker. */
const stepKey = 'tanstack.run-node.step'
/** Prefix of a step line on the child's stderr (left out of `stderr`). */
const stepPrefix = '[run-node step] '

/**
 * A statement of a program that marks the step it starts (`name`): a run
 * that times out names the last step reached and when each began.
 */
export const runNodeStep = (name: string) =>
  `globalThis[Symbol.for(${JSON.stringify(stepKey)})]?.(${JSON.stringify(name)})\n`

/** Run before the program (`--import`): the parent watchdog and the step marker. */
function watchdog(parentPid: number) {
  const thread = `const parent = ${parentPid}
setInterval(() => {
  if (process.ppid !== parent) {
    process.kill(process.pid, 'SIGKILL')
  }
}, 250)`
  // Node runs \`--import\` modules in every worker thread too: the
  // watchdog's own thread (and any other) must not start another one
  const module = `import { Worker, isMainThread } from 'node:worker_threads'
if (isMainThread) {
  globalThis[Symbol.for(${JSON.stringify(stepKey)})] = (name) => {
    process.stderr.write(${JSON.stringify(stepPrefix)} + name + '\\n')
  }
  globalThis[Symbol.for(${JSON.stringify(stepKey)})]('node started')
  new Worker(${JSON.stringify(thread)}, { eval: true }).unref()
}
`
  return `data:text/javascript,${encodeURIComponent(module)}`
}

/** Runs `program` (an ES module) with Node; resolves with its output. */
export function runNodeProgram(
  program: string,
  options: RunNodeOptions = {},
): Promise<RunNodeResult> {
  const timeout = options.timeout ?? 25_000
  const started = performance.now()
  const since = () => Math.round(performance.now() - started)
  /** What the parent saw of the run, in ms since the spawn. */
  const seen: { steps: Array<string>; stdout?: number; exit?: number } = {
    steps: [],
  }
  const progress = () =>
    [
      seen.steps.length
        ? `steps: ${seen.steps.join(', ')}`
        : 'no step: Node did not start the program',
      seen.stdout === undefined
        ? 'no stdout'
        : `stdout first written at ${seen.stdout} ms`,
      seen.exit === undefined
        ? 'the process had not exited'
        : `the process exited at ${seen.exit} ms but its output stayed open`,
    ].join('; ')
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [
        ...(options.nodeArgs ?? []),
        '--import',
        watchdog(process.pid),
        '--input-type=module',
        '--eval',
        program,
      ],
      {
        cwd: options.cwd,
        env: options.env,
        // (the largest stdout/stderr accepted)
        maxBuffer: 64 * 1024 * 1024,
        timeout,
        killSignal: 'SIGKILL',
      },
      (error, stdout, stderr) => {
        const ownStderr = stderr
          .split('\n')
          .filter((line) => !line.startsWith(stepPrefix))
          .join('\n')
        if (!error) {
          resolve({ stdout })
          return
        }
        const timedOut = error.killed && error.signal === 'SIGKILL'
        const failure = new (timedOut ? SettleTimeout : Error)(
          timedOut
            ? `the program did not finish within ${timeout} ms (killed); ${progress()}`
            : error.message,
          { cause: error },
        ) as RunNodeError
        failure.stdout = stdout
        failure.stderr = ownStderr
        reject(failure)
      },
    )
    let partial = ''
    child.stderr?.on('data', (chunk) => {
      const lines = (partial + String(chunk)).split('\n')
      partial = lines.pop()!
      for (const line of lines) {
        if (line.startsWith(stepPrefix)) {
          seen.steps.push(`${line.slice(stepPrefix.length)} at ${since()} ms`)
        }
      }
    })
    child.stdout?.once('data', () => {
      seen.stdout ??= since()
    })
    child.once('exit', () => {
      // (not the timeout's own kill)
      if (!child.killed) {
        seen.exit = since()
      }
    })
  })
}
