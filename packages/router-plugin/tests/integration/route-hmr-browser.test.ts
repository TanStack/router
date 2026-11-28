/**
 * Route HMR of React apps on Vite and Rsbuild: an edit shows its new code, in place where a hot update is
 * feasible, keeping the state React Refresh keeps, without page errors. Several edits share one dev server.
 */
import { describe } from 'vitest'
import { isAppError } from '../route-hmr-page'
import { it } from '../test'
import type { EditResult, RouteHmrPage } from '../route-hmr-page'

const fileRoute = (
  path: string,
  declarations: string,
  options: string,
) => `import { createFileRoute, notFound } from '@tanstack/react-router'
import { useState } from 'react'
${declarations}
export const Route = createFileRoute('${path}')({
  ${options}
})
`

const counter = (name: string, version: string) => `function ${name}() {
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(count + 1)}>${name} ${version} count {count}</button>
}`

/** Route files at `/<path>` whose component keeps a click count, per version. */
const statefulRoutes: Array<{
  name: string
  path: string
  route: (version: string) => string
  shows: (version: string) => string
}> = [
  {
    name: 'an arrow function component',
    path: 'arrow',
    route: (v) =>
      fileRoute(
        '/arrow',
        `const Page = () => {
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(count + 1)}>arrow ${v} count {count}</button>
}`,
        'component: Page,',
      ),
    shows: (v) => `arrow ${v} count`,
  },
  {
    name: 'two components',
    path: 'two',
    route: (v) =>
      fileRoute(
        '/two',
        `${counter('Two', v)}
function Failed() {
  return <p>failed ${v}</p>
}`,
        'component: Two,\n  errorComponent: Failed,',
      ),
    shows: (v) => `Two ${v} count`,
  },
  {
    name: 'components under quoted keys',
    path: 'quoted',
    route: (v) =>
      fileRoute(
        '/quoted',
        `${counter('Quoted', v)}
function Failed() {
  return <p>failed ${v}</p>
}`,
        `'component': Quoted,\n  'errorComponent': Failed,`,
      ),
    shows: (v) => `Quoted ${v} count`,
  },
  {
    name: 'a loader in its own chunk',
    path: 'loader-chunk',
    route: (v) =>
      fileRoute(
        '/loader-chunk',
        `function LoaderChunk() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>{data} count {count}</button>
}`,
        `loader: () => 'own chunk ${v}',
  component: LoaderChunk,
  codeSplitGroupings: [['loader'], ['component']],`,
      ),
    shows: (v) => `own chunk ${v} count`,
  },
  {
    name: 'a loader in the component chunk',
    path: 'shared-chunk',
    route: (v) =>
      fileRoute(
        '/shared-chunk',
        `function SharedChunk() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>{data} count {count}</button>
}`,
        `loader: () => 'component chunk ${v}',
  component: SharedChunk,
  codeSplitGroupings: [['component', 'loader']],`,
      ),
    shows: (v) => `component chunk ${v} count`,
  },
  {
    name: 'a value the loader and the component share',
    path: 'shared-value',
    route: (v) =>
      fileRoute(
        '/shared-value',
        `const label = 'label ${v}'
function SharedValue() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>{label} {data} count {count}</button>
}`,
        `loader: () => label,
  component: SharedValue,`,
      ),
    shows: (v) => `label ${v} label ${v} count`,
  },
  {
    name: 'user bindings named like the route HMR code',
    path: 'names',
    route: (v) =>
      fileRoute(
        '/names',
        `const hotData = 'data ${v}'
function handleRouteUpdate() {
  return 'update ${v}'
}
function Names() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>{data} {handleRouteUpdate()} count {count}</button>
}`,
        `loader: () => hotData,
  component: Names,`,
      ),
    shows: (v) => `data ${v} update ${v} count`,
  },
]

const indexRoute = (version: string, hooks = '') =>
  fileRoute(
    '/',
    `function Page() {
  const [count, setCount] = useState(0)
  ${hooks}
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>page ${version} {data} {Route.fullPath} count {count}</button>
}`,
    `loader: () => 'data ${version}',
  component: Page,`,
  )

const indexRouteWith = (version: string, options: string, loader: string) =>
  fileRoute(
    '/',
    `${counter('Page', version)}
function Failed() {
  return <p>failed ${version}</p>
}
function Pending() {
  return <p>pending ${version}</p>
}
function Missing() {
  return <p>missing ${version}</p>
}`,
    `loader: ${loader},
  component: Page,
  ${options}`,
  )

async function navigate(app: RouteHmrPage, to: string) {
  await app.evaluate(`window.__APP_ROUTER__.navigate({ to: '${to}' })`)
}

async function click(app: RouteHmrPage, shows: string, count: number) {
  await app.click('button')
  await app.page.waitForText(`${shows} ${count}`, { selector: '#app' })
}

/** An edit's result without the errors the app threw on purpose (`expected`). */
function hot(result: EditResult, ...expected: Array<string>) {
  return {
    reloaded: result.reloaded,
    errors: result.errors.filter(
      (error) => !expected.some((message) => isAppError(error, message)),
    ),
  }
}

const inPlace = { reloaded: false, errors: [] }

describe.each(['vite', 'rsbuild'] as const)('%s: a React app', (bundler) => {
  describe.each([true, false])(
    'with autoCodeSplitting: %s',
    (autoCodeSplitting) => {
      it('shows an edited route component in place with its state, the options the edit adds, changes or removes, and remounts a component whose hooks changed', async ({
        expect,
        openRouteHmrPage,
      }) => {
        const files: Record<string, string> = {
          'routes/index.tsx': indexRoute('v1'),
        }
        for (const { path, route } of statefulRoutes) {
          files[`routes/${path}.tsx`] = route('v1')
        }
        const app = await openRouteHmrPage({
          bundler,
          pluginOptions: { autoCodeSplitting },
          files,
          ready: 'page v1 data v1 / count 0',
        })
        await click(app, 'page v1 data v1 / count', 1)
        const edit = async (
          files: Record<string, string>,
          expected: string | RegExp,
        ) => hot(await app.edit(files, expected), 'loader failed')
        expect(
          await edit(
            { 'routes/index.tsx': indexRoute('v2') },
            'page v2 data v2 / count 1',
          ),
        ).toEqual(inPlace)
        // a component whose hooks changed remounts
        expect(
          await edit(
            {
              'routes/index.tsx': indexRoute(
                'v3',
                `const [other] = useState('other')`,
              ),
            },
            'page v3 data v3 / count 0',
          ),
        ).toEqual(inPlace)

        const failing = `() => {
    throw new Error('loader failed')
  }`
        const withError = 'errorComponent: Failed,'
        for (const version of ['v4', 'v5']) {
          expect(
            await edit(
              {
                'routes/index.tsx': indexRouteWith(version, withError, failing),
              },
              `failed ${version}`,
            ),
          ).toEqual(inPlace)
        }
        const withPending = `${withError}
  pendingComponent: Pending,
  pendingMs: 0,
  pendingMinMs: 0,`
        for (const version of ['v6', 'v7']) {
          expect(
            await edit(
              {
                'routes/index.tsx': indexRouteWith(
                  version,
                  withPending,
                  `() => new Promise(() => {})`,
                ),
              },
              `pending ${version}`,
            ),
          ).toEqual(inPlace)
        }
        const withNotFound = `${withPending}
  notFoundComponent: Missing,`
        for (const version of ['v8', 'v9']) {
          expect(
            await edit(
              {
                'routes/index.tsx': indexRouteWith(
                  version,
                  withNotFound,
                  `() => {
    throw notFound()
  }`,
                ),
              },
              `missing ${version}`,
            ),
          ).toEqual(inPlace)
        }

        for (const { name, path, route, shows } of statefulRoutes) {
          await navigate(app, `/${path}`)
          await app.page.waitForText(`${shows('v1')} 0`, {
            selector: '#app',
          })
          await click(app, shows('v1'), 1)
          expect(
            await edit(
              { [`routes/${path}.tsx`]: route('v2') },
              `${shows('v2')} 1`,
            ),
            name,
          ).toEqual(inPlace)
        }

        // removing the options the page loaded shows the default error component (in place: pinned in
        // known-bugs-route-hmr-removals.test.ts); last, as the pinned failure may reload the page
        await navigate(app, '/')
        await app.page.waitForText('missing v9', { selector: '#app' })
        await edit(
          { 'routes/index.tsx': indexRouteWith('v10', '', failing) },
          /^(?!.*failed v).*loader failed/,
        )
      })
    },
  )

  // SPEC J3.5; J3.3, G10 for options a factory call builds (a reload is fine, the edit must show)
  it('shows an edited root route in place, and the shell component the edit adds, changes or removes; an edit of a route whose options a factory call builds shows', async ({
    expect,
    openRouteHmrPage,
  }) => {
    const root = (version: string, shell = '') =>
      `import { createRootRoute, Outlet } from '@tanstack/react-router'
import { useState } from 'react'
function Root() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return (
    <div>
      <button onClick={() => setCount(count + 1)}>root ${version} {data} count {count}</button>
      <Outlet />
    </div>
  )
}
export const Route = createRootRoute({
  loader: () => 'data ${version}',
  component: Root,${
    shell &&
    `
  shellComponent: ({ children }) => (
    <div>
      <p>shell ${shell}</p>
      {children}
    </div>
  ),`
  }
})
`
    const factoryRoute = (version: string) =>
      `import { createFileRoute } from '@tanstack/react-router'
import { makeOptions } from './-options'
export const Route = createFileRoute('/')(makeOptions('${version}'))
`
    const app = await openRouteHmrPage({
      bundler,
      files: {
        'routes/__root.tsx': root('v1'),
        'routes/-options.tsx': `export const makeOptions = (version: string) => ({
  component: () => <p>made {version}</p>,
})
`,
        'routes/index.tsx': factoryRoute('v1'),
      },
      ready: 'root v1 data v1 count 0made v1',
    })
    await click(app, 'root v1 data v1 count', 1)
    expect(
      await app.edit(
        { 'routes/__root.tsx': root('v2') },
        'root v2 data v2 count 1',
      ),
    ).toEqual(inPlace)
    // adding or removing a shell may remount the route's component
    expect(
      await app.edit(
        { 'routes/__root.tsx': root('v3', 'v3') },
        /shell v3root v3 data v3 count \d+made v1/,
      ),
    ).toEqual(inPlace)
    await click(app, 'root v3 data v3 count', 1)
    expect(
      await app.edit(
        { 'routes/__root.tsx': root('v4', 'v4') },
        'shell v4root v4 data v4 count 1made v1',
      ),
    ).toEqual(inPlace)
    expect(
      await app.edit(
        { 'routes/__root.tsx': root('v5') },
        /^root v5 data v5 count \d+made v1$/,
      ),
    ).toEqual(inPlace)
    await app.edit({ 'routes/index.tsx': factoryRoute('v2') }, 'made v2')
  })
})

// A React route module stays a React Refresh boundary on Vite, also without a component or as the root route.
describe('vite: a React route module without a component, and a root route with an inline component', () => {
  it.for([true, false])(
    'apply their edits in place (autoCodeSplitting: %s)',
    async (autoCodeSplitting: boolean, { expect, openRouteHmrPage }) => {
      const root = (version: string) =>
        `import { createRootRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { useState } from 'react'
export const Route = createRootRoute({
  component: () => {
    const [count, setCount] = useState(0)
    const data = useRouterState({
      select: (state) => state.matches.map((match) => match.loaderData ?? '').join(''),
    })
    return (
      <div>
        <button onClick={() => setCount(count + 1)}>root ${version} {data} count {count}</button>
        <Outlet />
      </div>
    )
  },
})
`
      const index = (version: string) =>
        `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  loader: () => 'index ${version}',
  component: undefined,
})
`
      const app = await openRouteHmrPage({
        pluginOptions: { autoCodeSplitting },
        files: {
          'routes/__root.tsx': root('v1'),
          'routes/index.tsx': index('v1'),
        },
        ready: 'root v1 index v1 count 0',
      })
      await click(app, 'root v1 index v1 count', 1)
      expect(
        await app.edit(
          { 'routes/index.tsx': index('v2') },
          'root v1 index v2 count 1',
        ),
      ).toEqual(inPlace)
      expect(
        await app.edit(
          { 'routes/__root.tsx': root('v2') },
          'root v2 index v2 count 1',
        ),
      ).toEqual(inPlace)
    },
  )
})

// React Refresh patches route components that are not plain declarations in place without mounting them again
// (each counts its mounts in a state initializer). The split bodies have no JSX: with JSX the call is not split
// (pinned in known-bugs-code-splitter.test.ts).
describe('vite: an edited React route component written', () => {
  const route = (wrapper: string, call: string, version: string) =>
    `import { createFileRoute } from '@tanstack/react-router'
import { ${wrapper}, useState } from 'react'
export const Route = createFileRoute('/')({
  component: ${wrapper}(${call} {
    useState(() => (window.mounts = (window.mounts ?? 0) + 1))
    return 'inline ${version}'
  }),
})
`
  it.for([
    { name: 'inline in a memo call, split', wrapper: 'memo', call: '() =>' },
    {
      name: 'inline in a forwardRef call, split',
      wrapper: 'forwardRef',
      call: 'function (props, ref)',
    },
  ])(
    '$name shows in place without mounting again',
    async ({ wrapper, call }, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        pluginOptions: { autoCodeSplitting: true },
        files: { 'routes/index.tsx': route(wrapper, call, 'v1') },
        ready: 'inline v1',
      })
      expect(app.splitOutputs() > 0, 'split').toBe(true)
      const mounts = await app.evaluate<number>('window.mounts')
      expect(mounts).toBeGreaterThan(0)
      expect(
        await app.edit(
          { 'routes/index.tsx': route(wrapper, call, 'v2') },
          'inline v2',
        ),
      ).toEqual(inPlace)
      expect(await app.evaluate<number>('window.mounts')).toBe(mounts)
    },
  )
})

// An edit of a split loader runs the edited loader once.
describe.each(['vite', 'rsbuild'] as const)(
  '%s: an edit of a split loader',
  (bundler) => {
    const route = (groupings: string, version: string) =>
      `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  loader: () => {
    const w = window as any
    w.__loaderRuns = (w.__loaderRuns ?? 0) + 1
    return 'data ${version}'
  },
  component: Page,
  codeSplitGroupings: ${groupings},
})
function Page() {
  return <p>page {Route.useLoaderData()}</p>
}
`
    it.for([`[['loader'], ['component']]`, `[['component', 'loader']]`])(
      'runs the edited loader once (codeSplitGroupings: %s)',
      async (groupings: string, { expect, openRouteHmrPage }) => {
        const app = await openRouteHmrPage({
          bundler,
          pluginOptions: { autoCodeSplitting: true },
          files: { 'routes/index.tsx': route(groupings, 'v1') },
          ready: 'page data v1',
        })
        const runs = await app.evaluate<number>('window.__loaderRuns')
        expect(
          await app.edit(
            { 'routes/index.tsx': route(groupings, 'v2') },
            'page data v2',
          ),
        ).toEqual(inPlace)
        expect(await app.evaluate<number>('window.__loaderRuns')).toBe(runs + 1)
      },
    )
  },
)
