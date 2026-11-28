/**
 * With the Rsbuild and esbuild router plugins, a split component loads
 * lazily and renders.
 */
import { expect, test } from 'vitest'
import { BuildError } from '@tanstack/compiler-test-utils/build-harness'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { build, buildWithRsbuild, head, routeApp } from '../build-harness'
import type { BuildResult } from '@tanstack/compiler-test-utils/build-harness'

const splitRoute = `${head}import { heavy } from '../heavy'
function Page() {
  return <p>{heavy('MARK_COMPONENT')}</p>
}
export const Route = createFileRoute('/')({
  staticData: { label: 'MARK_ROUTE' },
  component: Page,
})
`
const heavy = `export function heavy(label: string) {
  return label
}
`

async function describeSplitRoute(app: BuildResult, env: 'ssr' | 'client') {
  const placement = {
    route: app.where('MARK_ROUTE'),
    component: app.where('MARK_COMPONENT'),
  }
  const run = await app.run(
    env === 'ssr'
      ? `return await entry.render(entry.Route.options.component)`
      : `await entry.mount(entry.Route.options.component)`,
  )
  return {
    placement,
    rendered: env === 'ssr' ? run.result : run.html,
  }
}

const splitRouteExpected = {
  ssr: {
    placement: { route: 'eager', component: 'lazy' },
    rendered: '<p>MARK_COMPONENT</p>',
  },
  client: {
    placement: { route: 'eager', component: 'lazy' },
    rendered: '<div id="root"><p>MARK_COMPONENT</p></div>',
  },
}

test('router plugin with Rsbuild loads a split component lazily and renders it (client)', async () => {
  const app = await buildWithRsbuild({
    files: routeApp(splitRoute, {
      env: 'client',
      files: { 'heavy.ts': heavy },
    }),
  })
  expect(await describeSplitRoute(app, 'client')).toEqual(
    splitRouteExpected.client,
  )
})

// main split nothing with esbuild, silently. Splitting or a build error are
// both valid (SPEC §1.3, J2.18).
test.each(['ssr', 'client'] as const)(
  'router plugin with esbuild loads a split component lazily and renders it, or refuses the build (%s)',
  async (env) => {
    let app: BuildResult
    try {
      app = await build({
        bundler: 'esbuild',
        env,
        files: routeApp(splitRoute, { env, files: { 'heavy.ts': heavy } }),
      })
    } catch (error) {
      if (!(error instanceof BuildError)) {
        throw error
      }
      expectDiagnostic(error, { severity: 'error' })
      return
    }
    expect(await describeSplitRoute(app, env)).toEqual(splitRouteExpected[env])
  },
)
