import { BuildError } from '@tanstack/compiler-test-utils/build-harness'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticsOf,
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { expect, it } from 'vitest'
import { tanstackRouter } from '../../src/vite'
import { build, clientMountEntry, head, routeApp } from '../build-harness'
import type { RouterPluginOptions } from '../build-harness'

// Invalid TypeScript (TS2440): an error on any channel (SPEC §5.7), or a page
// that renders; never a broken page.
it.each(['vite', 'rspack'] as const)(
  'a route file that imports and declares Route fails its build with an error, or renders (%s)',
  async (bundler) => {
    let outcome: string
    const { result, diagnostics } = await captureDiagnostics(async () => {
      try {
        return {
          app: await build({
            bundler,
            env: 'client',
            files: routeApp(
              `import { createFileRoute } from '@tanstack/react-router'
import { Route } from '../other'
export const Route = createFileRoute('/')({ component: () => <p>page</p> })
`,
              {
                env: 'client',
                files: { 'other.ts': 'export const Route = 1\n' },
              },
            ),
          }),
        }
      } catch (error) {
        if (error instanceof BuildError) {
          return { error }
        }
        throw error
      }
    })
    if (result.app) {
      outcome = String(
        (
          await result.app.run(
            `await entry.mount(entry.Route.options.component)`,
          )
        ).html,
      )
    } else {
      const reported = [...diagnosticsOf(result.error), ...diagnostics]
      outcome =
        findDiagnostics(reported, { severity: 'error' }).length > 0
          ? 'refused with an error'
          : `refused without an error:\n${reported.map((diagnostic) => diagnostic.text).join('\n')}`
    }
    expect([
      'refused with an error',
      '<div id="root"><p>page</p></div>',
    ]).toContain(outcome)
  },
)

it('splits the loader and the component of a Solid route into their own groups (vite)', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    framework: 'solid',
    files: routeApp(
      `import { createFileRoute } from '@tanstack/solid-router'
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: () => 'MARK_LOADER',
  component: () => <ul>{'MARK_COMPONENT'}</ul>,
})
`,
      { env: 'client', framework: 'solid' },
    ),
  })
  const run = await app.run(`const data = await entry.Route.options.loader()
const loaded = performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname)
await entry.mount(entry.Route.options.component)
return { data, loaded }`)
  const { data, loaded } = run.result as { data: string; loaded: Array<string> }
  const componentChunks = app.chunks
    .filter((chunk) => chunk.code.includes('MARK_COMPONENT'))
    .map((chunk) => chunk.fileName)
  expect({
    loader: app.where('MARK_LOADER'),
    component: app.where('MARK_COMPONENT'),
    data,
    componentLoadedWithLoader: componentChunks.filter((chunk) =>
      loaded.some((url) => url.endsWith(`/${chunk}`)),
    ),
    html: run.html,
  }).toEqual({
    loader: 'lazy',
    component: 'lazy',
    data: 'MARK_LOADER',
    componentLoadedWithLoader: [],
    html: '<div id="root"><ul>MARK_COMPONENT</ul></div>',
  })
})

const aboutRoute = (app: { root: string }) =>
  ({ severity: 'warning', file: 'routes/index.tsx', root: app.root }) as const
const reported = (app: {
  warnings: Array<unknown>
  consoleMessages: Array<unknown>
}) => [...app.warnings, ...app.consoleMessages]

const stateRoute = `${head}let state = 0
export const Route = createFileRoute('/')({
  loader: () => 1,
  component: () => <p>{state}</p>,
})
`

// The pre plugin's filter is anchored at the extension: split ids compile
// from the file's own text, and the build warns naming the route file.
it('a pre plugin that only the route module goes through is reported', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    minify: false,
    routerPlugins: (config: RouterPluginOptions) => [
      {
        name: 'anchored-pre-plugin',
        enforce: 'pre',
        transform(code: string, id: string) {
          return /routes\/index\.tsx$/.test(id)
            ? code
                .replace(
                  'let state = 0',
                  'let state = 0\n;(globalThis as any).__bump = () => { state = 42 }',
                )
                .replace(
                  'loader: () => 1',
                  'loader: () => { (globalThis as any).__bump(); return state }',
                )
            : null
        },
      },
      tanstackRouter(config),
    ],
    files: routeApp(stateRoute, {
      env: 'client',
      files: { 'entry.ts': clientMountEntry },
    }),
  })
  expect(
    findDiagnostics(reported(app), aboutRoute(app)).length,
  ).toBeGreaterThan(0)
})

it('a pre plugin that handles every id of the route file is not reported', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    minify: false,
    routerPlugins: (config: RouterPluginOptions) => [
      {
        name: 'query-agnostic-pre-plugin',
        enforce: 'pre',
        transform(code: string, id: string) {
          return /routes\/index\.tsx(\?|$)/.test(id)
            ? code.replace('let state = 0', 'let state = 1')
            : null
        },
      },
      tanstackRouter(config),
    ],
    files: routeApp(stateRoute, {
      env: 'client',
      files: { 'entry.ts': clientMountEntry },
    }),
  })
  expectNoDiagnostic(reported(app), aboutRoute(app))
})

// A loader plugin owns the route file's text under every id (R11): the split
// chunk is compiled from what it loads, as the route module is, and the build
// reports nothing.
it('a plugin that loads the route file under every id gives its text to the split chunks too', async () => {
  const loaded = `${head}export const Route = createFileRoute('/')({
  loader: () => 'LOADED_DATA',
  component: () => <p>LOADED_PAGE</p>,
})
`
  const app = await build({
    bundler: 'vite',
    env: 'client',
    minify: false,
    routerPlugins: (config: RouterPluginOptions) => [
      tanstackRouter(config),
      {
        name: 'route-loader',
        load(id: string) {
          return /routes\/index\.tsx(\?|$)/.test(id) ? loaded : null
        },
      },
    ],
    files: routeApp(
      `${head}export const Route = createFileRoute('/')({
  loader: () => 'DISK_DATA',
  component: () => <p>DISK_PAGE</p>,
})
`,
      { env: 'client', files: { 'entry.ts': clientMountEntry } },
    ),
  })
  const run = await app.run(`const data = await entry.Route.options.loader()
await entry.mount(entry.Route.options.component)
return data`)
  expect({ data: run.result, html: run.html }).toEqual({
    data: 'LOADED_DATA',
    html: '<div id="root"><p>LOADED_PAGE</p></div>',
  })
  expectNoDiagnostic(reported(app), aboutRoute(app))
})
