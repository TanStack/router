/**
 * The Vite server a test runner creates for a project that uses Start (the
 * `serve` command in the `test` mode, without HMR, in a process where
 * `VITEST` is set, as these tests' own worker is): `tanstackStart()` compiles
 * the project's code as in the app, but does not serve the app. So a
 * package that only uses Start's compile-time APIs needs neither a router
 * entry nor routes, and a test run leaves the project's route files alone.
 * The last rows run the Vitest CLI itself, twice, with its module cache on
 * disk. Source: #8965.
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
import type { InlineConfig } from 'vite'

const testsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** What Vitest's config resolution gives Vite. */
const testRun: InlineConfig = { mode: 'test', server: { hmr: false } }

const RP = '@tanstack/react-router'
const head = `import { createFileRoute } from '${RP}'\n`
const serverOnly = `export const secret = 'MARK_SECRET'\n`

/**
 * The test server of a package with only the files given: no router entry,
 * no routes (the harness's dev server adds both).
 */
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

  // The config of an app was planned, which needs a router entry:
  // "Could not resolve entry for router entry: router in <root>/src".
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

  // Start's server code imports the router entry. In a package without one,
  // Vite could not load that code at all: 'Missing "#tanstack-router-entry"
  // specifier in "@tanstack/start-server-core" package'.
  test("a server module that uses Start's server helpers loads", async () => {
    const server = await startPackageTestServer({
      'src/session.ts': `import { getCookie } from '@tanstack/react-start/server'
export const readSession = () => getCookie('session')
`,
    })

    const session = await server.import('/src/session.ts')

    expect(session.readSession).toBeTypeOf('function')
  })

  // The route generator ran for every project: it logged an error for the
  // missing routes directory.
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

  // A dev server and a build update the route path of a route file that was
  // moved, and fill an empty route file. A test run does not edit sources.
  test('route files are left as they are, with a warning', async () => {
    const stale = `${head}export const Route = createFileRoute('/moved-from')({ component: () => 'MARK_MOVED' })\n`
    const server = await startDevServer({
      config: testRun,
      files: { 'src/routes/moved.tsx': stale, 'src/routes/empty.tsx': '' },
    })

    expect(await server.read('src/routes/moved.tsx')).toBe(stale)
    expect(await server.read('src/routes/empty.tsx')).toBe('')
    // (the tree has the route by its location and leaves out the empty file)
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

  // A route file the generator lists is compiled as in the app: its
  // components are split out of client code, and its server-only options go.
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

// https://github.com/TanStack/router/issues/4620
describe('the dev server in the `test` mode, outside a test runner', () => {
  // `vite dev --mode test` answered "404 Cannot GET /": the dev server took
  // the mode for a test run and installed no middleware.
  test('serves the app', async () => {
    // (these tests run in a Vitest worker; a dev server someone starts for
    // an end-to-end run does not)
    vi.stubEnv('VITEST', undefined)
    onTestFinished(() => {
      vi.unstubAllEnvs()
    })
    const server = await startDevServer({
      config: { mode: 'test' },
      listen: true,
      files: {
        ...startServerEntryFiles,
        'src/router.ts': `import { createRouter } from '${RP}'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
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
  /**
   * An app whose tests run in jsdom with Vitest's module cache on disk;
   * `run()` runs `vitest run` in a process of its own, as in the app's
   * directory: a second run finds the cache of the first.
   */
  async function createVitestApp(
    files: Record<string, string>,
    start: Record<string, unknown> = {},
  ) {
    const app = await closeAtEnd(
      () =>
        createApp({
          dir: testsDir,
          prefix: '.start-vitest-run-',
          files: {
            'vitest.config.ts': `import { defineConfig } from 'vitest/config'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
export default defineConfig({
  plugins: [tanstackStart(${JSON.stringify(start)})],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    fsModuleCache: true,
  },
})
`,
            'src/router.ts': `import { createRouter } from '${RP}'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
            'src/routes/__root.tsx': `import { createRootRoute } from '${RP}'
export const Route = createRootRoute()
`,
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
    // (these tests run in a Vitest worker, whose settings are not passed on)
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
      /** `vitest run`; gives what the test file recorded. */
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

  /** A test file that records `expression` (JSON) in the app's directory. */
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

  // Start serves client code a route tree without the routes that only the
  // server uses, built from all route files. Vitest keyed the cached module
  // by the generated file, which lists every route and did not change.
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

  // A module's client code depends on whether the route generator lists it
  // (a route file is compiled, any other file is served as written), and
  // Vitest keys a cached module by its own file and the config. A virtual
  // route config is neither: the file it starts listing kept the code of the
  // run that served it as written.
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

    // (not listed: served as written)
    expect(await app.run()).toBe(true)

    await app.write({
      'routes.ts': virtualRoutes(`route('/posts', 'posts.tsx')`),
    })

    expect(await app.run()).toBe(false)
  })
})
