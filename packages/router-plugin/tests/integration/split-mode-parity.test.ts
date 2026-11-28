/**
 * Dev/build parity of the split decision (SPEC G13, J2.13, J2.2, J2.3): which
 * options are lazy, load together or are deleted is the same in dev and in a
 * production build, on Vite and Rsbuild, and is what the groupings' precedence
 * asks for. `-reverse` routes activate their options in reverse order.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginReact } from '@rsbuild/plugin-react'
import react from '@vitejs/plugin-react'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import {
  loadMarker,
  loadedModulesExpression,
} from '@tanstack/compiler-test-utils/importers'
import { tanstackRouter as tanstackRouterRspack } from '../../src/rspack'
import {
  buildShared,
  buildSharedWithRsbuild,
  routeHead,
} from '../build-harness'
import { startRouterDevServer } from '../dev-server'
import type { CodeSplitGroupings, RouterPluginOptions } from '../build-harness'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { BuildResult } from '@tanstack/compiler-test-utils/build-harness'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const options = [
  'component',
  'errorComponent',
  'pendingComponent',
  'notFoundComponent',
  'loader',
] as const

const defaultBehavior: CodeSplitGroupings = [
  ['component', 'errorComponent'],
  ['loader'],
]
const behaviorGroupings: CodeSplitGroupings = [['loader'], ['component']]
const routeGroupings: CodeSplitGroupings = [
  ['loader', 'component'],
  ['pendingComponent'],
  ['notFoundComponent', 'errorComponent'],
]

const pluginOptions: RouterPluginOptions = {
  codeSplittingOptions: {
    deleteNodes: ['ssr', 'server', 'headers'],
    defaultBehavior,
    splitBehavior: ({ routeId }) =>
      routeId.startsWith('/behavior') ? behaviorGroupings : undefined,
  },
}

const routes = [
  { id: '/', groupings: defaultBehavior, extra: '' },
  { id: '/reverse', groupings: defaultBehavior, extra: '' },
  {
    id: '/grouped',
    groupings: routeGroupings,
    extra: `\n  codeSplitGroupings: ${JSON.stringify(routeGroupings)},`,
  },
  {
    id: '/grouped-reverse',
    groupings: routeGroupings,
    extra: `\n  codeSplitGroupings: ${JSON.stringify(routeGroupings)},`,
  },
  { id: '/behavior', groupings: behaviorGroupings, extra: '' },
  { id: '/behavior-reverse', groupings: behaviorGroupings, extra: '' },
  // (`server` needs Start's types)
  {
    id: '/deleted',
    groupings: defaultBehavior,
    extra: `
  ssr: false,
  headers: () => ({ 'x-mark': 'MARK_DELETED_HEADER' }),`,
  },
]

const fileOf = (id: string) => (id === '/' ? 'index' : id.slice(1))

const markOf = (id: string, option: string) =>
  `MARK_${fileOf(id).replaceAll('-', '_').toUpperCase()}_${option.toUpperCase()}`

function appFiles() {
  const files: Record<string, string> = {
    'routes/__root.tsx': `import { Outlet, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: () => <Outlet /> })
`,
    'app.tsx': `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export { routeTree }
export const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
})
export async function renderAt(path: string, text: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  flushSync(() => root.render(createElement(RouterProvider, { router })))
  for (let tries = 0; tries < 200 && !container.innerHTML.includes(text); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const html = container.innerHTML
  root.unmount()
  container.remove()
  return html
}
`,
  }
  for (const { id, extra } of routes) {
    const name = fileOf(id)
    const imports = options
      .map(
        (option) =>
          `import { mark as ${option}Mark } from '../markers/${name}-${option}'`,
      )
      .join('\n')
    for (const option of options) {
      files[`markers/${name}-${option}.ts`] =
        `${loadMarker(`${id}:${option}`)}export const mark = '${markOf(id, option)}'\n`
    }
    files[`routes/${name}.tsx`] = `${routeHead()}${imports}
export const Route = createFileRoute('${id}')({
  loader: () => loaderMark,
  component: () => <p>{componentMark} {Route.useLoaderData()}</p>,
  errorComponent: () => <p>{errorComponentMark}</p>,
  pendingComponent: () => <p>{pendingComponentMark}</p>,
  notFoundComponent: () => <p>{notFoundComponentMark}</p>,${extra}
})
`
  }
  return files
}

const orderOf = (id: string) =>
  id.endsWith('-reverse') ? [...options].reverse() : [...options]

const observe = `const loaded = () => [...${loadedModulesExpression}]
const options = ${JSON.stringify(options)}
const result = {}
for (const route of Object.values(app.router.routesById)) {
  if (route.isRoot) continue
  const id = route.id
  const order = id.endsWith('-reverse') ? [...options].reverse() : options
  const lazy = {}
  const loadsWith = {}
  let data
  for (const option of order) {
    const before = loaded()
    const value = route.options[option]
    if (option === 'loader') {
      data = await (typeof value === 'function' ? value() : value?.handler?.())
    } else {
      await value?.preload?.()
    }
    const after = loaded().filter((name) => !before.includes(name))
    lazy[option] = after.includes(id + ':' + option)
    loadsWith[option] = options.filter((other) => other !== option && after.includes(id + ':' + other)).sort()
  }
  result[id] = {
    serverOptions: ['ssr', 'server', 'headers'].filter((key) => key in route.options),
    lazy,
    loadsWith,
    data,
  }
}
for (const id of Object.keys(result)) {
  result[id].html = await app.renderAt(id, result[id].data)
}
return result`

type Observation = Record<
  string,
  {
    serverOptions: Array<string>
    lazy: Record<string, boolean>
    loadsWith: Record<string, Array<string>>
    data: string
    renders: boolean
  }
>

function readObservation(
  observed: Record<string, Observation[string] & { html?: string }>,
): Observation {
  return Object.fromEntries(
    Object.entries(observed).map(([id, { html = '', ...route }]) => [
      id,
      {
        ...route,
        renders:
          html.includes(markOf(id, 'component')) && html.includes(route.data),
      },
    ]),
  )
}

// The first option of a group activated is lazy and loads the rest of it
function expectedObservation(): Observation {
  const observation: Observation = {}
  for (const { id, groupings } of routes) {
    const done = new Set<string>()
    const lazy: Record<string, boolean> = {}
    const loadsWith: Record<string, Array<string>> = {}
    for (const option of orderOf(id)) {
      const group = groupings.find((members) =>
        (members as Array<string>).includes(option),
      ) as Array<string> | undefined
      const first = group !== undefined && !done.has(option)
      lazy[option] = first
      loadsWith[option] = first
        ? group.filter((other) => other !== option).sort()
        : []
      group?.forEach((member) => done.add(member))
    }
    observation[id] = {
      serverOptions: [],
      lazy,
      loadsWith,
      data: markOf(id, 'loader'),
      renders: true,
    }
  }
  return observation
}

async function observeBuild(app: {
  run: (script: string) => Promise<{ result: unknown }>
}) {
  const { result } = await app.run(`const app = entry\n${observe}`)
  return readObservation(result as Observation)
}

const devPageFiles = {
  'index.html': `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`,
  'main.tsx': `import * as app from './app'
;(globalThis as any).__app = app
document.getElementById('app')!.textContent = 'MARK_READY'
`,
}

const vitePageFiles = {
  ...devPageFiles,
  'main.tsx': `import '@vitejs/plugin-react/preamble'\n${devPageFiles['main.tsx']}`,
}

async function observeDevPage(url: string) {
  const page = await openPage(url)
  try {
    await page.waitForText('MARK_READY', { selector: '#app' })
    const result = await page.page.evaluate<Observation>(
      `(async () => { const app = globalThis.__app\n${observe} })()`,
    )
    expect(page.errors).toEqual([])
    return readObservation(result)
  } finally {
    await page.close()
  }
}

describe('the split decision in dev and in a production build', () => {
  const observations: Record<string, Observation> = {}
  const deletedCode: Record<string, string> = {}

  let viteDev: Promise<{ url?: string; close: () => Promise<void> }> | undefined
  let rsbuildDev:
    | Promise<{ url?: string; close: () => Promise<void> }>
    | undefined
  let viteBuild: Promise<BuildResult> | undefined
  let rsbuildBuild: Promise<BuildResult> | undefined
  afterAll(async () => {
    for (const server of [viteDev, rsbuildDev]) {
      await server?.then(
        (opened) => opened.close(),
        () => {},
      )
    }
    for (const built of [viteBuild, rsbuildBuild]) {
      await built?.then(
        (app) => app.dispose(),
        () => {},
      )
    }
  })
  beforeAll(async () => {
    const files = appFiles()
    const entry = `export * from './app'\n`
    // Dev servers first, one at a time: a build sets the process's NODE_ENV
    viteDev = startRouterDevServer({
      browser: true,
      files: { ...files, ...vitePageFiles },
      pluginOptions,
      plugins: [react()],
      config: {
        optimizeDeps: {
          include: [
            'react',
            'react/jsx-dev-runtime',
            'react-dom',
            'react-dom/client',
            '@tanstack/react-router',
          ],
        },
      },
    })
    const viteServer = await viteDev
    try {
      observations.viteDev = await observeDevPage(viteServer.url!)
    } finally {
      await viteServer.close()
    }
    rsbuildDev = createRsbuildDevServer({
      dir: harnessDir,
      prefix: '.split-mode-parity-rsbuild-',
      browser: true,
      entry: 'main.tsx',
      files: { ...files, 'main.tsx': devPageFiles['main.tsx'] },
      config: { html: { mountId: 'app' } },
      plugins: ({ root }) => [
        pluginReact(),
        {
          name: 'split-mode-parity',
          setup(api) {
            api.modifyRspackConfig((config) => {
              config.plugins.push(
                tanstackRouterRspack({
                  target: 'react',
                  autoCodeSplitting: true,
                  routesDirectory: path.join(root, 'routes'),
                  generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
                  ...pluginOptions,
                }),
              )
            })
          },
        } satisfies RsbuildPlugin,
      ],
    })
    const rsbuildServer = await rsbuildDev
    try {
      observations.rsbuildDev = await observeDevPage(rsbuildServer.url!)
    } finally {
      await rsbuildServer.close()
    }
    await Promise.all([
      (async () => {
        const app = await (viteBuild = buildShared({
          bundler: 'vite',
          env: 'client',
          files: { ...files, 'entry.ts': entry },
          pluginOptions,
        }))
        observations.viteBuild = await observeBuild(app)
        deletedCode.vite = app.where('MARK_DELETED_HEADER')
      })(),
      (async () => {
        const app = await (rsbuildBuild = buildSharedWithRsbuild({
          files: { ...files, 'entry.ts': entry },
          pluginOptions,
        }))
        observations.rsbuildBuild = await observeBuild(app)
        deletedCode.rsbuild = app.where('MARK_DELETED_HEADER')
      })(),
    ])
  }, 90_000)

  test.each(['vite', 'rsbuild'])(
    '%s: the production build splits, groups and deletes as configured, and the routes work',
    (bundler) => {
      expect(observations[`${bundler}Build`]).toEqual(expectedObservation())
      expect(deletedCode[bundler]).toBe('nowhere')
    },
  )

  test.each(['vite', 'rsbuild'])(
    '%s: the dev server splits, groups and deletes like the production build, as configured',
    (bundler) => {
      expect(observations[`${bundler}Dev`]).toEqual(
        observations[`${bundler}Build`],
      )
      expect(observations[`${bundler}Dev`]).toEqual(expectedObservation())
    },
  )
})
