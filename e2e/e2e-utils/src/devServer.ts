import { spawn } from 'node:child_process'
import { once } from 'node:events'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { waitForServer } from './devServerWarmup'
import { appServerReadyPattern } from './webServer'

const binaries = {
  vite: 'node_modules/vite/bin/vite.js',
  rsbuild: 'node_modules/@rsbuild/core/bin/rsbuild.js',
}

const startTimeoutMs = 30_000
const stopTimeoutMs = 3_000

/**
 * Starts the dev server of the e2e project in `cwd` on a free port, and
 * resolves once it answers requests.
 *
 * Node runs the bundler directly, not through `pnpm exec`. A signal to `pnpm`
 * can end `pnpm` alone, and Vite refuses to start while another dev server of
 * the same project still runs. After `stop()`, the server has exited.
 */
export async function startDevServer(opts: {
  cwd: string
  toolchain?: string
  env?: NodeJS.ProcessEnv
}) {
  const binary = opts.toolchain === 'rsbuild' ? binaries.rsbuild : binaries.vite
  const child = spawn(
    process.execPath,
    [path.resolve(opts.cwd, binary), 'dev', '--port', '0'],
    {
      cwd: opts.cwd,
      env: { ...process.env, PORT: '0', VITE_SERVER_PORT: '0', ...opts.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  let log = ''
  child.stdout.on('data', (data: Buffer) => (log += data.toString()))
  child.stderr.on('data', (data: Buffer) => (log += data.toString()))

  const closed = once(child, 'close')
  // A failed spawn is reported by the `closed` race below.
  closed.catch(() => {})

  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
    }
    const forceKill = setTimeout(() => child.kill('SIGKILL'), stopTimeoutMs)
    try {
      await closed
    } finally {
      clearTimeout(forceKill)
    }
  }

  async function waitForPort() {
    const start = Date.now()
    while (Date.now() - start < startTimeoutMs) {
      const port = appServerReadyPattern.exec(stripVTControlCharacters(log))
        ?.groups?.E2E_APP_PORT
      if (port) {
        return port
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('The dev server did not print its URL in time')
  }

  try {
    const baseURL = await Promise.race([
      waitForPort().then(async (port) => {
        const url = `http://localhost:${port}`
        await waitForServer(url)
        return url
      }),
      closed.then(([code, signal]) => {
        throw new Error(`The dev server exited early (${signal ?? code})`)
      }),
    ])
    return { baseURL, getLog: () => log, stop }
  } catch (error) {
    await stop().catch(() => {})
    throw new Error(
      `${(error as Error).message}. Its output:\n${stripVTControlCharacters(log)}`,
      { cause: error },
    )
  }
}
