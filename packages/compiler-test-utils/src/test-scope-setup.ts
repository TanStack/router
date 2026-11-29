/**
 * Vitest `setupFiles` entry of the compiler test projects (runs once per file,
 * also with `isolate: false`). After each test: stubs and spies end
 * (`unstubEnvs`/`restoreMocks` would run only before the next test, after the
 * next file's `beforeAll`). After the file: run pages close, and the process
 * environment and working directory are the file's start ones again.
 */
import { afterAll, afterEach, vi } from 'vitest'
import { closeRunPages } from './browser'
import { spyOnPrinting } from './diagnostic-channel'

const cwd = process.cwd()
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  spyOnPrinting()
})

const environment = { ...process.env }
afterAll(async () => {
  try {
    await closeRunPages()
  } finally {
    process.chdir(cwd)
    for (const name of Object.keys(process.env)) {
      if (!(name in environment)) {
        delete process.env[name]
      }
    }
    Object.assign(process.env, environment)
  }
})
