/**
 * `<Hydrate>` in real Vite and Rsbuild production builds: where the children's
 * code ends up is asserted on build output, and that the children hydrate is
 * asserted in a real page that hydrates the server's HTML and clicks each
 * child.
 */
import ts from 'typescript'
import { describe, expect, test } from 'vitest'
import { originalFrameOf } from '@tanstack/compiler-test-utils/build-harness'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticPosition,
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../file-end'
import { StartBuildError, buildStartShared } from '../build-harness'
import { buildStart } from '../build-start'
import { typeCheck } from './start-compose-app'
import type { StartBuild, StartBundler } from '../build-harness'

const toggleSource = `import { useState } from 'react'
export function Toggle(props: { label: string }) {
  const [clicked, setClicked] = useState(false)
  return <button onClick={() => setClicked(true)}>{props.label}{clicked ? ' clicked' : ''}</button>
}
`

const pageEntries = {
  'entry-server.ts': `export * as pages from './src/pages'
export { createElement } from 'react'
export { renderToReadableStream } from 'react-dom/server'
`,
  'entry-client.ts': `export * as pages from './src/pages'
export { createElement } from 'react'
export { createRoot, hydrateRoot } from 'react-dom/client'
`,
}
const entry = { client: 'entry-client.ts', ssr: 'entry-server.ts' }

async function renderPages(build: StartBuild) {
  const { result } = await build.ssr.run(`const html = {}
for (const [name, Page] of Object.entries(entry.pages)) {
  try {
    const stream = await entry.renderToReadableStream(entry.createElement(Page))
    await stream.allReady
    html[name] = await new Response(stream).text()
  } catch (error) {
    html[name] = { error: String(error) }
  }
}
return html`)
  return result as Record<string, string | { error: string }>
}

interface Hydrated {
  read?: unknown
  text: string
  recoverableErrors: Array<string>
  consoleErrors: Array<string>
}

async function hydratePage(
  build: StartBuild,
  html: string,
  name: string,
  click: Array<string>,
  read?: string,
): Promise<Hydrated> {
  const { result } = await build.client.run(`const recoverableErrors = []
const consoleErrors = []
const logError = console.error
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '))
  logError(...args)
}
const root = document.getElementById('root')
root.innerHTML = ${JSON.stringify(html)}
entry.hydrateRoot(root, entry.createElement(entry.pages[${JSON.stringify(name)}]), {
  onRecoverableError: (error) => recoverableErrors.push(String(error)),
})
const button = (label) =>
  [...root.querySelectorAll('button')].find((candidate) => candidate.textContent.includes(label))
const requestsAt = []
const deadline = Date.now() + 10_000
for (const label of ${JSON.stringify(click)}) {
  while (!button(label)?.textContent.includes(label + ' clicked')) {
    if (Date.now() > deadline) {
      throw new Error('child did not respond to clicks: ' + label + ': ' + root.innerHTML)
    }
    button(label)?.click()
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  requestsAt.push(performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname))
}
return {
  text: root.textContent,
  recoverableErrors,
  consoleErrors,${read ? `\n  read: ${read},` : ''}
}`)
  return result as Hydrated
}

export function hydrateBuildSuite(bundler: StartBundler) {
  describe(`${bundler} build`, () => {
    let shared: Promise<StartBuild> | undefined
    let sharedHtml: ReturnType<typeof renderPages> | undefined
    const sharedApp = () =>
      (shared ??= openShared(() =>
        buildStartShared({
          bundler,
          entry,
          sourcemap: true,
          files: { ...pageEntries, ...sharedFiles },
        }),
      ))
    const openShared = closeAfterAll()

    async function hydrateShared(
      name: string,
      click: Array<string>,
      read?: string,
    ) {
      const build = await sharedApp()
      const html = (await (sharedHtml ??= renderPages(build)))[name]
      expect(typeof html, `server render of ${name}`).toBe('string')
      return hydratePage(build, html as string, name, click, read)
    }

    // When the parent's own module-level code runs, and where the chart's code
    // goes beside an eager barrel without side-effect hints, is left open (the
    // bundler's call).
    test.each([
      {
        name: 'a project module',
        page: 'chartProject',
        key: 'project',
        chart: ['lazy'],
      },
      {
        name: 'a package without side-effect hints',
        page: 'chartPlainWidgets',
        key: 'plain-widgets',
        chart: ['lazy', 'eager'],
      },
      {
        name: 'a package marked "sideEffects": false',
        page: 'chartPureWidgets',
        key: 'pure-widgets',
        chart: ['lazy'],
      },
    ])(
      'with the chart from $name, the server drops the fallback and the chart hydrates',
      async ({ page, key, chart }) => {
        const build = await sharedApp()
        expect(chart).toContain(build.client.where(`${key}-chart-marker`))
        expect({
          fallback: build.client.where(`${key}-fallback-marker`),
          serverFallback: build.ssr.where(`${key}-fallback-marker`),
        }).toEqual({
          fallback: 'eager',
          serverFallback: 'nowhere',
        })
        expect(['lazy', 'eager']).toContain(
          build.client.where(`${key}-format-marker`),
        )
        expect(await hydrateShared(page, [`${key}-chart-marker`])).toEqual({
          text: `Revenue ${key}-format-marker ${key}-chart-marker clicked`,
          recoverableErrors: [],
          consoleErrors: [],
        })
      },
    )

    test('two boundaries each load their own children lazily and hydrate on their own interaction', async () => {
      const build = await sharedApp()
      const chart = build.client.locate('two-chart-marker')
      const table = build.client.locate('two-table-marker')
      expect({ chart: chart.eager, table: table.eager }).toEqual({
        chart: [],
        table: [],
      })
      for (const [first, second, unopened] of [
        ['two-table-marker', 'two-chart-marker', chart.lazy],
        ['two-chart-marker', 'two-table-marker', table.lazy],
      ] as const) {
        const hydrated = await hydrateShared(
          'twoBoundaries',
          [first, second],
          'requestsAt',
        )
        expect(hydrated).toMatchObject({
          text: 'two-chart-marker clicked two-table-marker clicked',
          recoverableErrors: [],
          consoleErrors: [],
        })
        const [afterFirst, afterSecond] = hydrated.read as Array<Array<string>>
        const requested = (urls: Array<string>) =>
          unopened.some((file) => urls.some((url) => url.endsWith('/' + file)))
        expect(requested(afterFirst!)).toBe(false)
        expect(requested(afterSecond!)).toBe(true)
      }
    })

    test('module-level code only the children use is not duplicated', async () => {
      const build = await sharedApp()
      expect(build.client.where('helper-marker')).toBe('lazy')
      expect(['lazy', 'eager']).toContain(build.client.where('lib-marker'))
      expect(
        await hydrateShared('moduleLevel', ['lib-markerB helper-marker']),
      ).toEqual({
        text: 'lib-markerB helper-marker clicked',
        recoverableErrors: [],
        consoleErrors: [],
      })
    })

    let routes: Promise<Hydrated> | undefined
    test.each([
      { name: 'in their own groupings', route: 'separateGroups' },
      { name: 'in one grouping', route: 'oneGroup' },
      { name: 'split and unsplit (default groupings)', route: 'defaultGroups' },
    ])(
      'boundaries in route options $name hydrate in the boundaries the server renders',
      async ({ route }) => {
        const build = await sharedApp()
        expect(build.client.where(`${route}-page-marker`)).toBe('lazy')
        expect(build.client.where(`${route}-pending-marker`)).toBe('lazy')
        const hydrated = await (routes ??= hydrateShared(
          'routes',
          sharedRoutes.flatMap((name) => [
            `${name}-page-marker`,
            `${name}-pending-marker`,
          ]),
        ))
        expect(hydrated.text).toContain(
          `${route}-pending-marker clicked${route}-page-marker clicked`,
        )
        expect(hydrated).toMatchObject({
          recoverableErrors: [],
          consoleErrors: [],
        })
      },
    )

    test('boundaries in split route options that another option reads hydrate in the boundaries the server renders', async () => {
      const build = await buildStart({
        bundler,
        entry,
        files: {
          ...pageEntries,
          'src/toggle.tsx': toggleSource,
          ...splitRouteFiles(
            'read',
            `[['component'], ['pendingComponent']]`,
            `\n  head: () => ({ meta: [{ title: Page.name }] }),`,
          ),
          'src/pages.ts': routesPageModule(['read']),
        },
      })
      const html = (await renderPages(build)).routes
      expect(typeof html).toBe('string')
      expect(
        await hydratePage(build, html as string, 'routes', [
          'read-page-marker',
          'read-pending-marker',
        ]),
      ).toEqual({
        text: 'read-pending-marker clickedread-page-marker clicked',
        recoverableErrors: [],
        consoleErrors: [],
      })
    })

    test('an exported component of a route file that only the children render loads its imports with the chunk', async () => {
      const build = await buildStart({
        bundler,
        entry,
        sideEffects: false,
        files: {
          ...pageEntries,
          'src/toggle.tsx': toggleSource,
          'src/comments-chart.tsx': `import { Toggle } from './toggle'
export const CommentsChart = () => <Toggle label="route-export-marker" />
`,
          'src/routes/comments.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { CommentsChart } from '../comments-chart'
export function Comments() { return <CommentsChart /> }
function Page() { return <article><Hydrate when={interaction()}><Comments /></Hydrate></article> }
export const Route = createFileRoute('/comments')({ component: Page })
`,
          'src/pages.ts': `import { createElement } from 'react'
import { routeTree } from './routeTree.gen'
const route = (Object.values((routeTree as any).children) as Array<any>).find(
  (candidate) => candidate.options.path === '/comments',
)
export function routes() {
  return createElement(route.options.component)
}
`,
        },
      })
      expect(build.client.where('route-export-marker')).toBe('lazy')
      const html = (await renderPages(build)).routes
      expect(typeof html).toBe('string')
      expect(
        await hydratePage(build, html as string, 'routes', [
          'route-export-marker',
        ]),
      ).toEqual({
        text: 'route-export-marker clicked',
        recoverableErrors: [],
        consoleErrors: [],
      })
    })

    test('a browser-only hook only the fallback reads lets the server render the children, in a route file and a component file', async () => {
      const fallbackPage = (label: string) => `function Page() {
  const vp = useViewport()
  return <section><p>outside</p><Hydrate when={interaction()} fallback={<p>{vp}</p>}><Toggle label="${label}" /></Hydrate></section>
}`
      const imports = (
        up: string,
      ) => `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Toggle } from '${up}/toggle'
import { useViewport } from '${up}/browser-hook'
`
      const build = await buildStart({
        bundler,
        entry,
        files: {
          ...pageEntries,
          'src/toggle.tsx': toggleSource,
          'src/browser-hook.ts': `import { useState } from 'react'
export function useViewport() {
  const [width] = useState(() => (window.innerWidth > 0 ? 'vp-wide' : 'vp-narrow'))
  return width
}
`,
          'src/routes/viewport.tsx': `import { createFileRoute } from '@tanstack/react-router'
${imports('..')}${fallbackPage('fallback-route-marker')}
export const Route = createFileRoute('/viewport')({ component: Page })
`,
          'src/pages/viewport.tsx': `${imports('..')}export ${fallbackPage('fallback-file-marker')}
`,
          'src/pages.ts': `import { createElement } from 'react'
import { routeTree } from './routeTree.gen'
export { Page as file } from './pages/viewport'
const route = (Object.values((routeTree as any).children) as Array<any>).find(
  (candidate) => candidate.options.path === '/viewport',
)
export function routes() {
  return createElement(route.options.component)
}
`,
        },
      })
      const html = await renderPages(build)
      for (const [name, label] of [
        ['routes', 'fallback-route-marker'],
        ['file', 'fallback-file-marker'],
      ] as const) {
        expect(html[name]).toContain(label)
        expect(
          await hydratePage(build, html[name] as string, name, [label]),
        ).toEqual({
          text: `outside${label} clicked`,
          recoverableErrors: [],
          consoleErrors: [],
        })
      }
    })

    test('a lazily built cache and a scratch variable the page and the children both use build and read their values', async () => {
      const build = await buildStart({
        bundler,
        entry,
        files: {
          ...pageEntries,
          'src/toggle.tsx': toggleSource,
          'src/pages/cache.tsx': `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Toggle } from '../toggle'
let table: { n: number } | null = null
function getTable() { if (table === null) { table = { n: 42 } } return table }
let tmp = 0
function twice(n: number) { tmp = n * 2; return tmp }
export function Page() {
  return <section><i>{'outside-' + getTable().n + '-' + twice(5)}</i><Hydrate when={interaction()}><Toggle label={'cache-' + getTable().n + '-' + twice(21)} /></Hydrate></section>
}
`,
          'src/pages.ts': `export { Page as cache } from './pages/cache'
`,
        },
      })
      expect(problems(build.diagnostics)).toEqual([])
      const html = (await renderPages(build)).cache
      expect(typeof html).toBe('string')
      expect(
        await hydratePage(build, html as string, 'cache', ['cache-42-42']),
      ).toEqual({
        text: 'outside-42-10cache-42-42 clicked',
        recoverableErrors: [],
        consoleErrors: [],
      })
    })

    test('children reading the route of a boundary outside its component use the one route', async () => {
      const build = await buildStart({
        bundler,
        entry,
        files: {
          ...pageEntries,
          'src/toggle.tsx': toggleSource,
          'src/routes/badge.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Toggle } from '../toggle'
export const Route = createFileRoute('/badge')({ component: Page })
function Badge() { return <Toggle label={'badge-' + Route.options.path} /> }
export function PostBadge() { return <Hydrate when={interaction()}><Badge /></Hydrate> }
function Page() { return <div>page</div> }
`,
          'src/pages.ts': `import './routeTree.gen'
export { PostBadge as badge } from './routes/badge'
`,
        },
      })
      const html = (await renderPages(build)).badge
      expect(typeof html).toBe('string')
      expect(
        await hydratePage(build, html as string, 'badge', ['badge-/badge']),
      ).toEqual({
        text: 'badge-/badge clicked',
        recoverableErrors: [],
        consoleErrors: [],
      })
    })

    // Rspack before 2.3.2, which `@rsbuild/core ^2.2.13` allows, still emits
    // the unreferenced async chunk (web-infra-dev/rspack#15449).
    test.each([
      { name: 'without', marker: 'unused-plain-marker' },
      { name: 'with', marker: 'unused-hydrated-marker' },
    ])(
      'an unused exported component $name a boundary is not in the client',
      async ({ marker }) => {
        const build = await sharedApp()
        expect(build.client.where(marker)).toBe('nowhere')
      },
    )

    test.each([
      { name: 'a function', page: 'widgetFunction' },
      { name: 'a pure call', page: 'widgetPureCall' },
    ])(
      'an export only the children use, initialized by $name, loads lazily and hydrates',
      async ({ page }) => {
        const build = await sharedApp()
        expect(build.client.where(`${page}-marker`)).toBe('lazy')
        expect(await hydrateShared(page, [`${page}-marker`])).toEqual({
          text: `${page}-marker clicked`,
          recoverableErrors: [],
          consoleErrors: [],
        })
      },
    )

    test('an exported let the children of a split={false} boundary assign stays live', async () => {
      const build = await sharedApp()
      expectNoDiagnostic(problems(build.diagnostics), {
        file: 'src/pages/module-write-split-false.tsx',
        root: build.root,
      })
      expect(build.client.where('moduleWriteSplitFalse-marker')).toBe('eager')
      expect(
        await hydrateShared(
          'moduleWriteSplitFalse',
          ['moduleWriteSplitFalse-marker'],
          'entry.pages.splitFalseClicks',
        ),
      ).toEqual({
        text: 'moduleWriteSplitFalse-marker clicked',
        recoverableErrors: [],
        consoleErrors: [],
        read: 1,
      })
    })

    test('a ref in place of a reassigned let builds, hydrates and type-checks', async () => {
      const build = await sharedApp()
      expectNoDiagnostic(problems(build.diagnostics), {
        file: 'src/pages/timer-ref.tsx',
        root: build.root,
      })
      expect(
        await hydrateShared(
          'timerRef',
          ['timerRef-marker'],
          'typeof globalThis.__stoppedTimer',
        ),
      ).toEqual({
        text: 'timerRef-marker clicked',
        recoverableErrors: [],
        consoleErrors: [],
        read: 'number',
      })
      expect(
        typeCheck(build.root, ['src/pages/timer-ref.tsx'], {
          jsx: ts.JsxEmit.ReactJSX,
          jsxImportSource: 'react',
        }),
      ).toEqual([])
    })

    // Minifiers map the throw to different tokens: the column is left out.
    test.each([
      { name: 'minified', minify: true },
      { name: 'unminified', minify: false },
    ])(
      'client: a throw in the children maps to its line in the page ($name)',
      async ({ minify }) => {
        const build = minify
          ? await sharedApp()
          : await buildStart({
              bundler,
              entry,
              minify,
              sourcemap: true,
              files: {
                ...pageEntries,
                'src/pages/throwing.tsx': throwingPage,
                'src/chart.ts': `export const chart: any = {}\n`,
                'src/pages.ts': `export { Page as throwing } from './pages/throwing'\n`,
              },
            })
        expect(build.client.where('MARK_HYDRATE_THROW')).toBe('lazy')
        const { result: stack } = await build.client
          .run(`return await new Promise((resolve) => {
  const root = entry.createRoot(document.getElementById('root'), {
    onUncaughtError: (error) => resolve(error.stack),
  })
  root.render(entry.createElement(entry.pages.throwing))
})`)
        expect(stack).toMatch(/MARK_HYDRATE_THROW/)
        const { file, line } =
          originalFrameOf(build.client, stack as string) ?? {}
        expect({ file, line }).toEqual({
          file: 'src/pages/throwing.tsx',
          line: throwingPage
            .slice(0, throwingPage.indexOf('chart.missing'))
            .split('\n').length,
        })
      },
    )

    // SPEC J5.5, G5, §5.7: every channel of the failed build is read.
    test.each([
      { name: 'a function child', children: '{() => <p>child</p>}' },
      { name: 'a hook call', children: '<p>{useThing()}</p>' },
      {
        name: 'a private field of the enclosing class',
        children: '',
        page: `import { Hydrate } from '@tanstack/react-start'
import { idle } from '@tanstack/react-start/hydration'
class Formatter {
  #label = 'OK'
  render() {
    const model = this
    return <Hydrate when={idle()}><b>{model.#label}</b></Hydrate>
  }
}
export function Page() {
  return new Formatter().render()
}
`,
      },
    ] as Array<{ name: string; children: string; page?: string }>)(
      'client: $name in a boundary fails the build, naming the file and line',
      async (row) => {
        const page =
          row.page ??
          `import { useEffect } from 'react'
import { Hydrate } from '@tanstack/react-start'
import { idle } from '@tanstack/react-start/hydration'
import { useThing } from '../hooks'
export function Page() {
  return (
    <main>
      <Hydrate when={idle()}>${row.children}</Hydrate>
    </main>
  )
}
`
        const failure = await buildStart({
          bundler,
          entry,
          files: {
            ...pageEntries,
            'src/hooks.ts': `import { useId } from 'react'\nexport const useThing = () => useId()\n`,
            'src/pages/unsafe.tsx': page,
            'src/pages.ts': `export { Page as unsafe } from './pages/unsafe'\n`,
          },
        }).then(
          () => undefined,
          (error: unknown) => error,
        )
        expect(failure, 'the build fails').toBeInstanceOf(StartBuildError)
        expectDiagnostic(problems((failure as StartBuildError).diagnostics), {
          severity: 'error',
          file: 'src/pages/unsafe.tsx',
          position: { line: diagnosticPosition(page, '<Hydrate').line },
        })
      },
    )

    // SPEC J5.5
    test.each([
      {
        name: 'a function reading a let the component reassigns',
        setup: `let timer: number | undefined
  useEffect(() => {
    timer = window.setInterval(() => {}, 1000)
  }, [])
  `,
        children: `<button
        onClick={() => clearInterval(timer)}
      >stop</button>`,
        at: 'clearInterval(timer)',
      },
      {
        name: 'a module let the children assign',
        module: `let last = ''
export const readLast = () => last
`,
        children: `<button onClick={() => { last = 'x' }}>b</button>`,
      },
      {
        name: 'a module let their component assigns',
        module: `let last = ''
export const readLast = () => last
function Btn() {
  return <button onClick={() => { last = 'x' }}>b</button>
}
`,
        children: '<Btn />',
      },
      {
        name: 'a var a top-level statement declares, which the children assign',
        module: `if (typeof window !== 'undefined') { var flag: unknown = globalThis.length }
`,
        children: `<button onClick={() => { flag = 1 }}>{String(flag)}</button>`,
      },
    ] as Array<{
      name: string
      children: string
      setup?: string
      at?: string
      module?: string
    }>)(
      'client: $name in a boundary builds with one warning, in place',
      async ({ children, setup = '', at = '<Hydrate', module = '' }) => {
        const page = `import { useEffect } from 'react'
import { Hydrate } from '@tanstack/react-start'
import { idle } from '@tanstack/react-start/hydration'
${module}export function Page() {
  ${setup}return (
    <main>
      <Hydrate when={idle()}>${children}<i>MARK_IN_PLACE</i></Hydrate>
    </main>
  )
}
`
        const build = await buildStart({
          bundler,
          entry,
          files: {
            ...pageEntries,
            'src/pages/kept.tsx': page,
            'src/pages.ts': `export { Page as kept } from './pages/kept'\n`,
          },
        })
        expectDiagnostic(problems(build.diagnostics), {
          severity: 'warning',
          file: 'src/pages/kept.tsx',
          root: build.root,
          position: { line: diagnosticPosition(page, at).line },
        })
        expect(build.client.where('MARK_IN_PLACE')).toBe('eager')
      },
    )
  })
}

const throwingPage = `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { chart } from '../chart'
const title = 'title'
export function Page() {
  return (
    <Hydrate when={load()}>
      <b>{title}{chart.missing.MARK_HYDRATE_THROW}</b>
    </Hydrate>
  )
}
`

const splitRouteFiles = (name: string, groupings?: string, more = '') => ({
  [`src/routes/${name}.tsx`]: `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Toggle } from '../toggle'
export const Route = createFileRoute('/${name}')({${groupings ? `\n  codeSplitGroupings: ${groupings},` : ''}
  pendingComponent: Pending,
  component: Page,${more}
})
function Pending() {
  return <Hydrate when={interaction()}><Toggle label="${name}-pending-marker" /></Hydrate>
}
function Page() {
  return <section><Hydrate when={interaction()}><Toggle label="${name}-page-marker" /></Hydrate></section>
}
`,
})

const routesPageModule = (
  names: Array<string>,
) => `import { createElement, Fragment } from 'react'
import { routeTree } from './routeTree.gen'
const options = (path: string) =>
  (Object.values((routeTree as any).children) as Array<any>).find(
    (route) => route.options.path === path,
  ).options
const routeOptions = ${JSON.stringify(names.map((name) => `/${name}`))}.map(options)
export function routes() {
  return createElement(
    Fragment,
    null,
    ...routeOptions.flatMap((route) => [
      createElement(route.pendingComponent),
      createElement(route.component),
    ]),
  )
}
`

const sharedRoutes = ['separateGroups', 'oneGroup', 'defaultGroups']

const chartPage = (key: string, chartImport: string) => ({
  [`src/pages/chart-${key}.tsx`]: `import { Hydrate } from '@tanstack/react-start'
import { visible } from '@tanstack/react-start/hydration'
${chartImport}
import { FallbackPane } from './chart-${key}-fallback'
import { formatValue } from './chart-${key}-format'
const chartTitle = formatValue('Revenue')
export function Page() {
  return <Hydrate when={visible()} fallback={<FallbackPane />}><Chart title={chartTitle} /></Hydrate>
}
`,
  [`src/pages/chart-${key}-fallback.tsx`]: `export const FallbackPane = () => <p>${key}-fallback-marker</p>\n`,
  [`src/pages/chart-${key}-format.ts`]: `export const formatValue = (value: string) => value + ' ${key}-format-marker'\n`,
})

const widgetsPackage = (name: string, manifest: Record<string, unknown>) => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({
    name,
    type: 'module',
    ...manifest,
  }),
  [`node_modules/${name}/chart.js`]: `import { useState } from 'react'
import { jsxs } from 'react/jsx-runtime'
export const Chart = (props) => {
  const [clicked, setClicked] = useState(false)
  return jsxs('button', { onClick: () => setClicked(true), children: [props.title, ' ${name}-chart-marker', clicked ? ' clicked' : ''] })
}
`,
  [`node_modules/${name}/other.js`]: `export const Other = () => 'other'\n`,
  [`node_modules/${name}/index.js`]: `export { Chart } from './chart.js'
export { Other } from './other.js'
`,
})

const widgetPage = (name: string, widget: string) => ({
  [`src/pages/${name}.tsx`]: `import { useState } from 'react'
import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { initialize } from '../initialize'
export const Widget = ${widget}
export function Page() {
  return <Hydrate when={load()}><Widget /></Hydrate>
}
`,
})
const widgetComponent = (name: string) => `function Widget() {
  const [clicked, setClicked] = useState(false)
  return <button onClick={() => setClicked(true)}>${name}-marker{clicked ? ' clicked' : ''}</button>
}`

const sharedFiles: Record<string, string> = {
  'src/toggle.tsx': toggleSource,
  'src/initialize.ts': `export const initialize = <T,>(key: string, component: T) => {
  const counts = ((globalThis as any).__initialized ??= {})
  counts[key] = (counts[key] ?? 0) + 1
  return component
}
`,
  'src/chart.ts': `export const chart: any = {}\n`,
  'src/pages/throwing.tsx': throwingPage,
  ...chartPage('project', `import { Chart } from './chart-project-chart'`),
  'src/pages/chart-project-chart.tsx': `import { useState } from 'react'
export const Chart = (props: { title: string }) => {
  const [clicked, setClicked] = useState(false)
  return <button onClick={() => setClicked(true)}>{props.title} project-chart-marker{clicked ? ' clicked' : ''}</button>
}
`,
  ...chartPage(
    'plain-widgets',
    `import { Chart, Other } from 'plain-widgets'
console.log(Other)`,
  ),
  ...widgetsPackage('plain-widgets', {}),
  ...chartPage(
    'pure-widgets',
    `import { Chart, Other } from 'pure-widgets'
console.log(Other)`,
  ),
  ...widgetsPackage('pure-widgets', { sideEffects: false }),
  'src/pages/two-chart.tsx': `import { useState } from 'react'
export const Chart = () => {
  const [clicked, setClicked] = useState(false)
  return <button onClick={() => setClicked(true)}>two-chart-marker{clicked ? ' clicked' : ''}</button>
}
`,
  'src/pages/two-table.tsx': `import { useState } from 'react'
export const Table = () => {
  const [clicked, setClicked] = useState(false)
  return <button onClick={() => setClicked(true)}>{' '}two-table-marker{clicked ? ' clicked' : ''}</button>
}
`,
  'src/pages/two-boundaries.tsx': `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Chart } from './two-chart'
import { Table } from './two-table'
export function Page() {
  return <><Hydrate when={interaction()}><Chart /></Hydrate><Hydrate when={interaction()}><Table /></Hydrate></>
}
`,
  'src/lib.ts': `export const source = ['lib-marker', { b: 'B' }] as const\n`,
  'src/pages/module-level.tsx': `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { source } from '../lib'
import { Toggle } from '../toggle'
const [a, { b }] = source
function helper(value: string) {
  return value + ' helper-marker'
}
export function Page() {
  return <Hydrate when={load()}><Toggle label={helper(a + b)} /></Hydrate>
}
`,
  ...splitRouteFiles('separateGroups', `[['component'], ['pendingComponent']]`),
  ...splitRouteFiles('oneGroup', `[['component', 'pendingComponent']]`),
  ...splitRouteFiles('defaultGroups'),
  'src/hydrated-widgets.tsx': `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
export function UnusedHydratedWidget() {
  return <div><Hydrate when={load()}><section>unused-hydrated-marker</section></Hydrate></div>
}
export function UsedHydratedWidget() {
  return <p>used</p>
}
`,
  'src/plain-widgets.tsx': `export function UnusedPlainWidget() {
  return <div><section>unused-plain-marker</section></div>
}
export function UsedPlainWidget() {
  return <p>used</p>
}
`,
  ...widgetPage('widgetFunction', widgetComponent('widgetFunction')),
  ...widgetPage(
    'widgetPureCall',
    `/* @__PURE__ */ initialize('widgetPureCall', ${widgetComponent('widgetPureCall')})`,
  ),
  'src/pages/module-write-split-false.tsx': `import { useState } from 'react'
import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
export let splitFalseClicks = 0
export function Page() {
  const [clicked, setClicked] = useState(false)
  return (
    <Hydrate when={load()} split={false}>
      <button onClick={() => { splitFalseClicks++; setClicked(true) }}>moduleWriteSplitFalse-marker{clicked ? ' clicked' : ''}</button>
    </Hydrate>
  )
}
`,
  'src/pages/timer-ref.tsx': `import { useEffect, useRef, useState } from 'react'
import { Hydrate } from '@tanstack/react-start'
import { idle } from '@tanstack/react-start/hydration'
export function Page() {
  const timer = useRef<number>(undefined)
  const [clicked, setClicked] = useState(false)
  useEffect(() => {
    timer.current = window.setInterval(() => {}, 1000)
    return () => clearInterval(timer.current)
  }, [])
  return (
    <main>
      <Hydrate when={idle()}>
        <button
          onClick={() => {
            clearInterval(timer.current)
            ;(globalThis as { __stoppedTimer?: number }).__stoppedTimer = timer.current
            setClicked(true)
          }}
        >timerRef-marker{clicked ? ' clicked' : ''}</button>
      </Hydrate>
    </main>
  )
}
`,
  'src/pages.ts': `export { Page as chartProject } from './pages/chart-project'
export { Page as timerRef } from './pages/timer-ref'
export { Page as chartPlainWidgets } from './pages/chart-plain-widgets'
export { Page as chartPureWidgets } from './pages/chart-pure-widgets'
export { Page as twoBoundaries } from './pages/two-boundaries'
export { Page as moduleLevel } from './pages/module-level'
export { Page as widgetFunction } from './pages/widgetFunction'
export { Page as widgetPureCall } from './pages/widgetPureCall'
export { routes } from './route-pages'
export { UsedHydratedWidget } from './hydrated-widgets'
export { UsedPlainWidget } from './plain-widgets'
export { Page as throwing } from './pages/throwing'
export { Page as moduleWriteSplitFalse, splitFalseClicks } from './pages/module-write-split-false'
`,
  'src/route-pages.ts': routesPageModule(sharedRoutes),
}
