/**
 * Controls of the public in-process plugin host (plugin-host.ts), fast
 * tier: the plugins a user configures run in a real Vite dev server
 * (middleware mode) on an app on disk, and the host hands the test what a
 * user gets, by resolved module, not by spelling:
 * - server code evaluates through the environment's module runner; a module
 *   reached through different specifiers (relative, root-absolute, through a
 *   plugin's virtual module) is one instance;
 * - an edit settles and the next evaluation sees it;
 * - what a plugin reports on any channel is in `diagnostics`.
 * The plugins here stand for any public plugin: nothing in the host knows
 * them (no hook placement, id or query).
 */
import { afterAll, beforeEach, describe, expect } from 'vitest'
import {
  expectNoProblems,
  problems,
  spyOnPrinting,
} from '../src/diagnostic-channel'
import { withBuildEnvironment } from '../src/build-harness'
import { createDevServer } from '../src/dev-server'
import { expectDiagnostic } from '../src/diagnostics'
import { test } from '../src/test'
import type { Plugin } from 'vite'

/**
 * A plugin as a user configures one: serves `virtual:counter` (a module
 * that re-exports the app's counter through a root-absolute specifier) and
 * rewrites `__MARK__` in the app's modules.
 */
function userPlugin(options: { warn?: 'console' | 'context' } = {}): Plugin {
  return {
    name: 'user-plugin',
    resolveId(id) {
      return id === 'virtual:counter' ? '\0virtual:counter' : null
    },
    load(id) {
      return id === '\0virtual:counter'
        ? `export { count, increment } from '/src/counter.ts'\n`
        : null
    },
    transform(code, id) {
      if (!id.includes('/src/') || !code.includes('__MARK__')) {
        return null
      }
      if (options.warn === 'console') {
        console.warn(`[user-plugin] rewrote a marker in ${id}`)
      } else if (options.warn === 'context') {
        this.warn(`rewrote a marker in ${id}`)
      }
      return code.replaceAll('__MARK__', 'MARKED')
    },
  }
}

const files = {
  'src/counter.ts': `export let count = 0
export const increment = () => ++count
`,
  'src/server.ts': `import { increment } from './counter'
import { count, increment as viaVirtual } from 'virtual:counter'
import { count as viaRoot } from '/src/counter.ts'
export const marker = '__MARK__'
export const run = () => {
  increment()
  viaVirtual()
  return { count, viaRoot }
}
`,
}

/** The plugin host's options: the app and the user's plugin. */
const served = (warn?: 'console' | 'context') => ({
  files,
  plugins: [userPlugin({ warn })],
})

test('server code runs through the module runner; a module is one instance whatever the specifier', async ({
  pluginHost,
}) => {
  const app = await pluginHost(served())
  const server = await app.importServer('/src/server.ts')
  expect(server.marker).toBe('MARKED')
  // Two increments through two spellings, read through a third: one module
  expect(server.run()).toEqual({ count: 2, viaRoot: 2 })
  expect(await app.transform('/src/server.ts', 'ssr')).toContain('MARKED')
})

test('an edit settles; the next evaluation runs the edited module', async ({
  pluginHost,
}) => {
  const app = await pluginHost(served())
  expect((await app.importServer('/src/server.ts')).marker).toBe('MARKED')
  await app.edit({
    'src/server.ts': `export const marker = 'edited __MARK__'\n`,
  })
  expect((await app.importServer('/src/server.ts')).marker).toBe(
    'edited MARKED',
  )
})

test.for(['console', 'context'] as const)(
  'a plugin warning through %s is in the merged diagnostics',
  async (warn, { pluginHost }) => {
    const app = await pluginHost(served(warn))
    const since = app.diagnostics.length
    await app.importServer('/src/server.ts')
    const reported = app.diagnostics.slice(since)
    expectDiagnostic(problems(reported), {
      severity: 'warning',
      file: 'src/server.ts',
      root: app.root,
    })
    expect(() => expectNoProblems(reported)).toThrow()
    // The dev server's text log reads the same channels
    expect(app.dev.logs.some((log) => log.includes('rewrote a marker'))).toBe(
      true,
    )
  },
)

test('nothing reported: a quiet plugin leaves no problem on any channel', async ({
  pluginHost,
}) => {
  const app = await pluginHost(served())
  await app.importServer('/src/server.ts')
  expectNoProblems(app.diagnostics)
})

// One NODE_ENV per process: a dev server closed while a build of the same
// test runs leaves the build's value alone, and the build puts back the dev
// server's (Vitest puts back the test's own before the next test)
test('a dev server closed during a build leaves the build its NODE_ENV', async ({
  pluginHost,
}) => {
  const app = await pluginHost(served())
  let during: string | undefined
  await withBuildEnvironment('production', [], async () => {
    await app.close()
    during = process.env.NODE_ENV
  })
  expect([during, process.env.NODE_ENV]).toEqual(['production', 'development'])
})

// A dev server a test opens for the file (a host started on first use)
// keeps NODE_ENV and its capture of what is printed for the next tests,
// until it closes
describe('a dev server the file shares', () => {
  // (as `test-scope-setup` does: the spies back after Vitest's reset)
  beforeEach(spyOnPrinting)
  let server: Awaited<ReturnType<typeof createDevServer>> | undefined
  afterAll(() => server?.close())
  test('opened by the first test', async () => {
    server = await createDevServer({
      dir: import.meta.dirname,
      files: { 'src/a.ts': 'export const a = 1\n' },
    })
  })
  test('runs under development in the next, and still reads what is printed', () => {
    expect(process.env.NODE_ENV).toBe('development')
    console.error('printed in the next test')
    expect(server!.diagnostics.map(({ text }) => text)).toContain(
      'printed in the next test',
    )
  })
})
