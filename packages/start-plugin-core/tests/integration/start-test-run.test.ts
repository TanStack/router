/**
 * The Vite server a test runner creates for a Start project (`serve` in `test`
 * mode, without HMR, with `VITEST` set) compiles the project's code as in the
 * app but does not serve it: no router entry or routes are needed, and route
 * files are left alone (#8965).
 */
import { realpathSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { expectNoProblems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import {
  workspacePackage,
  workspacePackageLinks,
} from '@tanstack/compiler-test-utils/workspace-packages'
import { startRuntimeLinks } from '../build-harness'
import {
  startDevServer,
  startPlugin,
  startServerEntryFiles,
} from '../dev-server'
import { rootRouteFile, routerFile } from '../request-probe'
import type { InlineConfig } from 'vite'
import type { Plugin } from 'vitest/config'

const testsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const testRun: InlineConfig = { mode: 'test', server: { hmr: false } }

const RP = '@tanstack/react-router'
const head = `import { createFileRoute } from '${RP}'\n`
const serverOnly = `export const secret = 'MARK_SECRET'\n`

function startPackageTestServer(files: Record<string, string>) {
  return closeAtEnd(() =>
    createDevServer({
      dir: testsDir,
      prefix: '.start-test-run-',
      config: testRun,
      files: {
        'harness/client-entry.ts': `export {}\n`,
        'harness/server-entry.ts': `export {}\n`,
        ...files,
      },
      symlinks: startRuntimeLinks('react'),
      plugins: ({ root }) => [startPlugin(root, {})],
    }),
  )
}

describe('a package without a router entry and without routes', () => {
  const files = {
    'src/server-only.ts': serverOnly,
    'src/runtime.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
import { secret } from './server-only'
export const where = createIsomorphicFn()
  .server(() => 'MARK_SERVER ' + secret)
  .client(() => 'MARK_CLIENT')
`,
  }

  test("the client gets the client's code and the server gets the server's", async () => {
    const server = await startPackageTestServer(files)

    const client = await server.transform('/src/runtime.ts', 'client')
    expect(client).toContain('MARK_CLIENT')
    expect(client).not.toContain('MARK_SERVER')
    expect(client).not.toContain('server-only')

    const ssr = await server.transform('/src/runtime.ts', 'ssr')
    expect(ssr).toContain('MARK_SERVER')
    expect(ssr).toContain('server-only')
    expect(ssr).not.toContain('MARK_CLIENT')
  })

  test('the client code of a server function has no handler', async () => {
    const server = await startPackageTestServer({
      'src/greeting.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn({ method: 'POST' }).handler(() => 'MARK_HANDLER')
`,
    })

    expect(await server.transform('/src/greeting.ts', 'client')).not.toContain(
      'MARK_HANDLER',
    )
  })

  test("a server module that uses Start's server helpers loads", async () => {
    const server = await startPackageTestServer({
      'src/session.ts': `import { getCookie } from '@tanstack/react-start/server'
export const readSession = () => getCookie('session')
`,
    })

    const session = await server.import('/src/session.ts')

    expect(session.readSession).toBeTypeOf('function')
  })

  test.each([{ routerEntry: false }, { routerEntry: true }])(
    'no route tree is generated and nothing is reported (router entry: $routerEntry)',
    async ({ routerEntry }) => {
      const server = await startPackageTestServer({
        ...files,
        ...(routerEntry && {
          'src/router.ts': 'export function getRouter() {}\n',
        }),
      })
      await server.transform('/src/runtime.ts', 'client')

      await expect(server.read('src/routeTree.gen.ts')).rejects.toThrow(
        'ENOENT',
      )
      expectNoProblems(server.diagnostics)
    },
  )
})

describe('an app with routes', () => {
  test('the route tree is generated when the server starts', async () => {
    const server = await startDevServer({
      config: testRun,
      files: {
        'src/routes/about.tsx': `${head}export const Route = createFileRoute('/about')({ component: () => 'MARK_ABOUT' })\n`,
      },
    })

    expect(await server.read('src/routeTree.gen.ts')).toContain(`'/about'`)
  })

  test('route files are left as they are, with a warning', async () => {
    const stale = `${head}export const Route = createFileRoute('/moved-from')({ component: () => 'MARK_MOVED' })\n`
    const server = await startDevServer({
      config: testRun,
      files: { 'src/routes/moved.tsx': stale, 'src/routes/empty.tsx': '' },
    })

    expect(await server.read('src/routes/moved.tsx')).toBe(stale)
    expect(await server.read('src/routes/empty.tsx')).toBe('')
    const routeTree = await server.read('src/routeTree.gen.ts')
    expect(routeTree).toContain(`'/moved'`)
    expect(routeTree).not.toContain('moved-from')
    expect(routeTree).not.toContain('empty')
    for (const file of ['src/routes/moved.tsx', 'src/routes/empty.tsx']) {
      expectDiagnostic(server.diagnostics, {
        severity: 'warning',
        file,
        root: server.root,
      })
    }
  })

  test('a route file is code-split and loses its server-only options in client code', async () => {
    const server = await startDevServer({
      config: testRun,
      files: {
        'src/server-only.ts': serverOnly,
        'src/routes/api.tsx': `${head}import { secret } from '../server-only'
export const Route = createFileRoute('/api')({
  server: { handlers: { GET: () => new Response('MARK_HANDLER ' + secret) } },
  component: () => 'MARK_COMPONENT',
})
`,
      },
    })

    const client = await server.transform('/src/routes/api.tsx', 'client')
    expect(client).not.toContain('MARK_COMPONENT')
    expect(client).not.toContain('MARK_HANDLER')
    expect(client).not.toContain('server-only')

    const ssr = await server.transform('/src/routes/api.tsx', 'ssr')
    expect(ssr).toContain('MARK_HANDLER')
    expect(ssr).toContain('server-only')
  })
})

// #4620
describe('the dev server in the `test` mode, outside a test runner', () => {
  test('serves the app', async () => {
    // These tests run in a Vitest worker; a dev server started for an
    // end-to-end run does not.
    vi.stubEnv('VITEST', undefined)
    onTestFinished(() => {
      vi.unstubAllEnvs()
    })
    const server = await startDevServer({
      config: { mode: 'test' },
      listen: true,
      files: {
        ...startServerEntryFiles,
        'src/router.ts': routerFile(RP),
        'src/routes/health.ts': `${head}export const Route = createFileRoute('/health')({
  server: { handlers: { GET: () => new Response('MARK_HOME') } },
})
`,
      },
    })

    expect(await server.fetch('/health')).toEqual({
      status: 200,
      body: 'MARK_HOME',
    })
  })
})

describe('Vitest with its module cache', () => {
  // Vitest 4.1 names the hook `experimental_defineCacheKeyGenerator`; 5
  // renames it (and keeps the old name, deprecated)
  test.for(['defineCacheKeyGenerator', 'experimental_defineCacheKeyGenerator'])(
    'Start keys its compiled modules through the Vitest hook named %s',
    async (name) => {
      const generators: Array<unknown> = []
      const plugins = (await startPlugin(testsDir, {})).flat(Infinity as 1)
      for (const plugin of plugins as Array<Plugin | null>) {
        plugin?.configureVitest?.({
          [name]: (generator: unknown) => generators.push(generator),
        } as never)
      }

      expect(generators).toEqual([expect.any(Function)])
    },
  )

  async function createVitestApp(
    files: Record<string, string>,
    start: Record<string, unknown> = {},
    // (the config's code: more plugins, more `test` options)
    config: { plugins?: string; test?: string } = {},
  ) {
    const app = await closeAtEnd(
      () =>
        createApp({
          dir: testsDir,
          prefix: '.start-vitest-run-',
          files: {
            'vitest.config.ts': `import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
export default defineConfig({
  plugins: [tanstackStart(${JSON.stringify(start)}), ${config.plugins ?? ''}],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    fsModuleCache: true,${config.test ?? ''}
  },
})
`,
            'src/router.ts': routerFile(RP),
            'src/routes/__root.tsx': rootRouteFile(RP),
            ...files,
          },
          symlinks: {
            ...startRuntimeLinks('react'),
            ...workspacePackageLinks(['@tanstack/virtual-file-routes']),
            'node_modules/jsdom': realpathSync(
              path.join(
                workspacePackage('@tanstack/react-start'),
                'node_modules/jsdom',
              ),
            ),
          },
        }),
      (opened) => opened.dispose(),
    )
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !name.startsWith('VITEST') && name !== 'NODE_ENV',
      ),
    )
    return {
      root: app.root,
      read: (file: string) => readFile(path.join(app.root, file), 'utf8'),
      write: async (next: Record<string, string>) => {
        for (const [file, code] of Object.entries(next)) {
          await writeFile(path.join(app.root, file), code)
        }
      },
      run: async () => {
        await runNodeProgram(
          `import { startVitest } from 'vitest/node'
const vitest = await startVitest('test', [], { watch: false })
await vitest?.close()
process.exit(process.exitCode ?? 0)
`,
          { cwd: app.root, env, timeout: 50_000 },
        )
        return JSON.parse(
          await readFile(path.join(app.root, 'recorded.json'), 'utf8'),
        ) as unknown
      },
    }
  }

  const recordingTest = (imports: string, expression: string) =>
    `import { writeFileSync } from 'node:fs'
import { test } from 'vitest'
${imports}
test('records', () => {
  // (the working directory is the app's)
  writeFileSync('recorded.json', JSON.stringify(${expression}))
})
`

  const healthRoute = (
    options = '',
  ) => `${head}export const Route = createFileRoute('/api/health')({
  server: { handlers: { GET: () => new Response('ok') } },${options}
})
`

  test('a client test gets the route tree of the current route files, not the one of an earlier run', async () => {
    const app = await createVitestApp({
      'src/routes/api/health.ts': healthRoute(),
      'tests/route-ids.test.ts': recordingTest(
        `import { createRouter } from '${RP}'
import { routeTree } from '../src/routeTree.gen'`,
        'Object.keys(createRouter({ routeTree }).routesById).sort()',
      ),
    })

    expect(await app.run()).toEqual(['__root__'])
    const routeTree = await app.read('src/routeTree.gen.ts')

    await app.write({
      'src/routes/api/health.ts': healthRoute('\n  component: () => null,'),
    })

    expect(await app.run()).toEqual(['/api/health', '__root__'])
    expect(await app.read('src/routeTree.gen.ts')).toBe(routeTree)
  })

  test('a client test gets the route tree of the current route files with the tree outside the source directory', async () => {
    const tree = 'node_modules/.tree/routeTree.gen.js'
    const app = await createVitestApp(
      {
        'src/routes/api/health.ts': healthRoute(),
        'tests/route-ids.test.ts': recordingTest(
          `import { createRouter } from '${RP}'
import { routeTree } from '../${tree}'`,
          'Object.keys(createRouter({ routeTree }).routesById).sort()',
        ),
      },
      { router: { generatedRouteTree: `../${tree}`, disableTypes: true } },
      { test: `\n    server: { deps: { inline: [/\\/\\.tree\\//] } },` },
    )

    expect(await app.run()).toEqual(['__root__'])

    await app.write({
      'src/routes/api/health.ts': healthRoute('\n  component: () => null,'),
    })

    expect(await app.run()).toEqual(['/api/health', '__root__'])
  })

  test('a file the generator starts listing gets the client code of a route, not the one of an earlier run', async () => {
    const virtualRoutes = (children: string) =>
      `import { rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [${children}])
`
    const app = await createVitestApp(
      {
        'routes.ts': virtualRoutes(''),
        'src/routes/posts.tsx': `${head}export const Route = createFileRoute('/posts')({
  server: { handlers: { GET: () => new Response('MARK_HANDLER') } },
  component: () => 'MARK_COMPONENT',
})
`,
        'tests/posts.test.ts': recordingTest(
          `import { Route } from '../src/routes/posts'`,
          `'server' in Route.options`,
        ),
      },
      { router: { virtualRouteConfig: './routes.ts' } },
    )

    expect(await app.run()).toBe(true)

    await app.write({
      'routes.ts': virtualRoutes(`route('/posts', 'posts.tsx')`),
    })

    expect(await app.run()).toBe(false)
  })
  // A module's Start compile reads the modules it imports, which its cache key doesn't hold.
  test('a test gets a module whose imported helper stopped being a Start factory since an earlier run, with the edit', async () => {
    const app = await createVitestApp({
      'src/helper.ts': `export { createClientOnlyFn as wrap } from '@tanstack/react-start'\n`,
      'src/consumer.ts': `import { wrap } from './helper'
export const value = wrap(() => 'original')()
`,
      'tests/consumer.test.ts': recordingTest(
        `import { value } from '../src/consumer'`,
        'value',
      ),
    })

    expect(await app.run()).toBe('original')

    await app.write({
      'src/helper.ts': `export const wrap = (f: () => string) => () => 'edited'\n`,
    })

    expect(await app.run()).toBe('edited')
  })

  test('a test gets a module another plugin serves as JavaScript whose imported helper stopped being a Start factory since an earlier run, with the edit', async () => {
    const app = await createVitestApp(
      {
        'src/helper.ts': `export { createClientOnlyFn as wrap } from '@tanstack/react-start'\n`,
        'src/consumer.custom': `import { wrap } from './helper'
export const value = wrap(() => 'original')()
`,
        'tests/consumer.test.ts': recordingTest(
          `import { value } from '../src/consumer.custom'`,
          'value',
        ),
      },
      {},
      {
        plugins: `{
    name: 'custom-modules',
    load(id) {
      if (id.endsWith('.custom')) {
        return { code: readFileSync(id, 'utf8'), moduleType: 'js' }
      }
    },
  }`,
      },
    )

    expect(await app.run()).toBe('original')

    await app.write({
      'src/helper.ts': `export const wrap = (f: () => string) => () => 'edited'\n`,
    })

    expect(await app.run()).toBe('edited')
  })
})
