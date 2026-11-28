/**
 * Route HMR in Solid and Vue apps on Vite and Rsbuild: an edit shows the new loader data and component body in
 * place, and a split route keeps the component the page rendered (SPEC J3.2).
 */
import { describe } from 'vitest'
import { it } from '../test'

const route = (target: 'solid' | 'vue', version: string) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p>page ${version} {${target === 'vue' ? 'data.value' : 'data()'}}</p>
}
`

describe.each([
  { bundler: 'vite', target: 'solid' },
  { bundler: 'vite', target: 'vue' },
  { bundler: 'rsbuild', target: 'solid' },
  { bundler: 'rsbuild', target: 'vue' },
] as const)('$bundler: a $target app', ({ bundler, target }) => {
  it.for([true, false])(
    'shows the new code of an edited route file in place (autoCodeSplitting: %s)',
    async (autoCodeSplitting: boolean, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        bundler,
        target,
        pluginOptions: { autoCodeSplitting },
        files: { 'routes/index.tsx': route(target, 'v1') },
        ready: 'page v1 data v1',
      })
      if (bundler === 'vite') {
        expect(app.splitOutputs() > 0, 'split').toBe(autoCodeSplitting)
      }
      const liveComponent = `window.__APP_ROUTER__.routesById['/'].options.component`
      await app.evaluate(`window.shownComponent = ${liveComponent}`)
      expect(
        await app.edit(
          { 'routes/index.tsx': route(target, 'v2') },
          'page v2 data v2',
        ),
      ).toEqual({ reloaded: false, errors: [] })
      if (autoCodeSplitting) {
        expect(
          await app.evaluate(`window.shownComponent === ${liveComponent}`),
          'the split component is kept',
        ).toBe(true)
      }
    },
  )
})

const solidRoot = (version: string) =>
  `import { Outlet, createRootRoute } from '@tanstack/solid-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  return <div><p>root ${version}</p><Outlet /></div>
}
`

// SPEC J3.5. main on Rsbuild kept showing the old Solid root component.
describe.each(['vite', 'rsbuild'] as const)('%s: a solid app', (bundler) => {
  it.for([true, false])(
    'shows the new code of an edited root route in place (autoCodeSplitting: %s)',
    async (autoCodeSplitting: boolean, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        bundler,
        target: 'solid',
        pluginOptions: { autoCodeSplitting },
        files: {
          'routes/__root.tsx': solidRoot('v1'),
          'routes/index.tsx': route('solid', 'v1'),
        },
        ready: /root v1[\s\S]*page v1 data v1/,
      })
      const result = await app.edit(
        { 'routes/__root.tsx': solidRoot('v2') },
        /root v2[\s\S]*page v1 data v1/,
      )
      expect(result).toEqual({ reloaded: false, errors: [] })
    },
  )
})
