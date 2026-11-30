/**
 * A route file mounted at another path by the virtual route config (its id
 * changes, its text does not) is compiled again with what its new id decides
 * (SPEC J1.10, J2.13; `splitBehavior` reads the id), on each dev server.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectRouteIdChangeAfterWarmStart,
  expectRouteIdChangeRebuildsRoute,
} from '../generator-dev-scenarios'
import { generatorDevApp, route, scriptHolds } from '../generator-dev-app'
import type { WebpackPluginInstance } from 'webpack'

test.each(['webpack', 'rsbuild', 'vite'] as const)(
  'a route id change rebuilds the route module (%s dev)',
  async (bundler) => {
    await expectRouteIdChangeRebuildsRoute(bundler)
  },
)

// (with hash snapshots webpack does not build a file written again unchanged)
test('a route id change rebuilds the route module written again unchanged (webpack dev, hash snapshots)', async () => {
  await expectRouteIdChangeRebuildsRoute('webpack', {
    rewritten: true,
    webpack: { snapshot: { module: { hash: true } } },
  })
})

/** An app plugin whose `buildModule` hook throws once, at the first rebuild of a module `routeFile` takes. */
function failsOnce(routeFile: RegExp) {
  const builds = new Map<string, number>()
  const state = { failed: false }
  const plugin: WebpackPluginInstance = {
    apply(compiler) {
      compiler.hooks.thisCompilation.tap('test-fails-once', (compilation) => {
        compilation.hooks.buildModule.tap('test-fails-once', (module) => {
          const resource = 'resource' in module ? String(module.resource) : ''
          if (!routeFile.test(resource)) {
            return
          }
          const n = (builds.get(resource) ?? 0) + 1
          builds.set(resource, n)
          if (n === 2 && !state.failed) {
            state.failed = true
            throw new Error('the app plugin failed')
          }
        })
      })
    },
  }
  return { plugin, state }
}

/** An edit of a file the route change did not touch. */
const unrelatedEdit = {
  'routes/index.tsx': `${route('/', 'MARK_INDEX')}// saved\n`,
}

// The rebuild after the id change fails its compilation; the next
// compilation (an unrelated edit) builds the module, with its new id.
test('a failed rebuild of the route module fails one compilation, and the next one builds it (webpack dev)', async () => {
  const fails = failsOnce(/\/contact\.tsx$/)
  const app = await expectRouteIdChangeRebuildsRoute('webpack', {
    webpack: { plugins: [fails.plugin] },
    then: unrelatedEdit,
  })
  expect(fails.state.failed).toBe(true)
  expectDiagnostic(app.diagnostics(), { severity: 'error' })
  const contact = await app.read('routes/contact.tsx')
  await app.edit({
    'routes/contact.tsx': contact.replace(
      'MARK_CONTACT',
      'MARK_CONTACT_EDITED',
    ),
  })
  await app.visit('/about', 'MARK_CONTACT_EDITED')
  expect(app.errors()).toEqual([])
})

/** A route whose id is a binding the generator leaves as is: remounting it changes its id, not its text. */
const remountable = (id: string, mark: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
const id = '${id}' as any
export const Route = createFileRoute(id)({
  component: Page,
})
function Page() {
  return <p>${mark}</p>
}
`
const twoRoutes = (one: string, two: string) =>
  `import { index, rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [index('index.tsx'), route('${one}', 'one.tsx'), route('${two}', 'two.tsx')])
`

// One config edit remounts two routes (their ids change, their texts do not)
// whose new ids split their components; the first of their rebuilds fails.
// The next compilation (an unrelated edit) builds both, split.
test('two route id changes, the first rebuild failing: the next compilation builds both (webpack dev)', async () => {
  const fails = failsOnce(/\/(one|two)\.tsx$/)
  const app = await generatorDevApp({
    bundler: 'webpack',
    links: ['@tanstack/virtual-file-routes'],
    webpack: { plugins: [fails.plugin] },
    pluginOptions: {
      virtualRouteConfig: './routes.ts',
      codeSplittingOptions: {
        // (kept in the bundle at their first ids)
        splitBehavior: ({ routeId }) =>
          routeId === '/one' || routeId === '/two' ? [['loader']] : undefined,
      },
    },
    files: {
      'routes.ts': twoRoutes('/one', '/two'),
      'routes/index.tsx': route('/', 'MARK_INDEX'),
      'routes/one.tsx': remountable('/one', 'MARK_ONE'),
      'routes/two.tsx': remountable('/two', 'MARK_TWO'),
    },
  })
  const holding = async () =>
    (await app.scripts()).flatMap((script) =>
      ['MARK_ONE', 'MARK_TWO'].filter((mark) => scriptHolds(script, mark)),
    )
  await app.visit('/', 'MARK_INDEX')
  expect((await holding()).sort()).toEqual(['MARK_ONE', 'MARK_TWO'])

  await app.edit({ 'routes.ts': twoRoutes('/first', '/second') })
  expect(fails.state.failed).toBe(true)
  expectDiagnostic(app.diagnostics(), { severity: 'error' })
  await app.edit(unrelatedEdit)
  await app.visit('/', 'MARK_INDEX')
  expect(await holding()).toEqual([])
  await app.navigate('/first', 'MARK_ONE')
  await app.navigate('/second', 'MARK_TWO')
  expect(app.errors()).toEqual([])
})

// (a warm start restores the route module without compiling it)
test.each([
  { bundler: 'webpack', whileDown: false },
  { bundler: 'webpack', whileDown: true },
  { bundler: 'rsbuild', whileDown: false },
  { bundler: 'rsbuild', whileDown: true },
] as const)(
  'a route id change after a start from the persistent cache rebuilds the route module ($bundler dev, made while the server was down: $whileDown)',
  async ({ bundler, whileDown }) => {
    await expectRouteIdChangeAfterWarmStart(bundler, whileDown)
  },
)
