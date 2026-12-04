/**
 * Source maps in development (SPEC G6): a throw in the route module, in what
 * the loader and the split component share and in the split component maps,
 * through the maps the Vite, Rsbuild and webpack dev servers serve, to its
 * line in the route file as written. Source: #6667, #3828.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { pluginReact } from '@rsbuild/plugin-react'
import react from '@vitejs/plugin-react'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import {
  loadMarker,
  loadedModulesExpression,
} from '@tanstack/compiler-test-utils/importers'
import {
  emittedSourcePath,
  expectMapsTo,
  inlineSourceMap,
  positionAt,
  tokenOffsets,
  traceStack,
} from '@tanstack/compiler-test-utils/source-maps'
import { tanstackRouter } from '../../src/vite'
import { rootRoute, routeHead } from '../build-harness'
import { pageHtml, runInPage } from '../route-app'
import { openWebpackHmrPage } from '../serial'
import type { AnySourceMap } from '@tanstack/compiler-test-utils/source-maps'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { PluginHost } from '@tanstack/compiler-test-utils/plugin-host'

const appsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const route = `${routeHead()}import { pageLabel } from '../page-label'
function fail(): never {
  throw new Error('MARK_SHARED_THROW')
}
function Page(): never {
  throw new Error('MARK_PAGE_THROW ' + typeof fail + pageLabel)
}
export const Route = createFileRoute('/')({
  loader: (input?: { which?: string }) => {
    if (input?.which === 'loader') {
      throw new Error('MARK_LOADER_THROW')
    }
    return fail()
  },
  component: Page,
})
`
const markers = ['MARK_SHARED_THROW', 'MARK_PAGE_THROW ', 'MARK_LOADER_THROW']

const pageLabel = `${loadMarker('page-label')}export const pageLabel = ''\n`

/** Each throw's stack, by marker; the modules loaded with the route module. */
const probe = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Route } from './routes/index'

export const loadedWithRoute = [...${loadedModulesExpression}]

const stackOf = async (run: () => unknown) => {
  try {
    await run()
  } catch (error) {
    return (error as Error).stack
  }
  return undefined
}

export async function throws() {
  const options = Route.options as any
  const loader =
    typeof options.loader === 'function' ? options.loader : options.loader.handler
  const stacks: Record<string, string | undefined> = {
    MARK_LOADER_THROW: await stackOf(() => loader({ which: 'loader' })),
    MARK_SHARED_THROW: await stackOf(() => loader({})),
  }
  await options.component.preload?.()
  let thrown: unknown
  const root = createRoot(document.createElement('div'), {
    onUncaughtError: (error) => {
      thrown = error
    },
  })
  flushSync(() => root.render(createElement(options.component)))
  stacks['MARK_PAGE_THROW '] = (thrown as Error | undefined)?.stack
  return stacks
}
`

/** Where the string `marker` starts in the route file (1-based line). */
function lineOf(marker: string) {
  return positionAt(route, tokenOffsets(route, { string: marker })[0]!).line
}

/** The files the frames of a stack name. */
const frameLocations = (stack: string) =>
  stack
    .split('\n')
    .flatMap(
      (line) =>
        /((?:[a-z][\w+.-]*:\/\/?)?[^\s()@]+?):(\d+):(\d+)\)?\s*$/.exec(
          line,
        )?.[1] ?? [],
    )
    .filter((location) => /^https?:\/\//.test(location))

/** The top frame of each throw maps to its line in the route file. */
function expectThrowsMapToRouteFile(
  stacks: Record<string, string | undefined>,
  maps: Map<string, AnySourceMap | undefined>,
  root: string,
  mapUrl: (location: string) => string | undefined,
  only: Array<string> = markers,
) {
  for (const marker of only) {
    const stack = stacks[marker]
    expect(stack, `the stack of ${marker}`).toBeDefined()
    const [top] = traceStack(stack!, (location) => maps.get(location))
    expect(top, `the top frame of ${marker}: ${stack}`).toBeDefined()
    const map = maps.get(top!.location)
    expect(map, `${top!.location} (${marker}) has a source map`).toBeDefined()
    expectMapsTo(map!, top!.generated, {
      file: 'routes/index.tsx',
      root,
      mapUrl: mapUrl(top!.location),
      line: lineOf(marker),
      text: route,
    })
  }
}

describe('vite dev server', () => {
  let throws: {
    stacks: Record<string, string | undefined>
    maps: Map<string, AnySourceMap | undefined>
    root: string
    origin: string
    loadedWithRoute: Array<string>
  }
  let hosting: Promise<PluginHost> | undefined
  let paging: Promise<BrowserPage> | undefined
  afterAll(async () => {
    await paging?.then(
      (page) => page.close(),
      () => {},
    )
    await hosting?.then(
      (host) => host.close(),
      () => {},
    )
  })
  beforeAll(async () => {
    hosting = createPluginHost({
      dir: appsDir,
      prefix: '.dev-source-maps-',
      files: {
        'index.html': pageHtml,
        'routes/__root.tsx': rootRoute,
        'routes/index.tsx': route,
        'page-label.ts': pageLabel,
        'probe.ts': probe,
      },
      client: true,
      config: {
        optimizeDeps: {
          noDiscovery: true,
          include: [
            'react',
            'react/jsx-runtime',
            'react/jsx-dev-runtime',
            'react-dom',
            'react-dom/client',
            '@tanstack/react-router',
          ],
        },
      },
      plugins: () => [
        tanstackRouter({
          target: 'react',
          routesDirectory: './routes',
          generatedRouteTree: './routeTree.gen.ts',
          autoCodeSplitting: true,
        }),
        react(),
      ],
    })
    const host = await hosting
    paging = openPage('about:blank')
    const page = await paging
    const {
      result: { stacks, loadedWithRoute },
    } = await runInPage<{
      stacks: Record<string, string | undefined>
      loadedWithRoute: Array<string>
    }>(
      page.page,
      host,
      '/probe.ts',
      'return { loadedWithRoute: module.loadedWithRoute, stacks: await module.throws() }',
    )
    const maps = await mapsOfFrames(stacks, host.dev.url!)
    const origin = new URL(host.dev.url!).origin
    throws = { stacks, maps, root: host.root, origin, loadedWithRoute }
  }, 60_000)

  // main: the split and shared modules' maps name the route file with the
  // splitter's query (#6667).
  const rows = [
    { name: 'the loader', marker: 'MARK_LOADER_THROW' },
    {
      name: 'a function the loader and the split component share',
      marker: 'MARK_SHARED_THROW',
    },
    { name: 'the split component', marker: 'MARK_PAGE_THROW ' },
  ]
  test('the split component is not loaded with the route module', () => {
    expect(throws.loadedWithRoute).not.toContain('page-label')
  })
  for (const { name, marker } of rows) {
    test(`a throw in ${name} maps to its line in the route file, which its module names as its source`, () => {
      const { stacks, maps, root, origin } = throws
      // (a module's URL path is relative to the app root)
      expectThrowsMapToRouteFile(
        stacks,
        maps,
        root,
        (location) => path.join(root, new URL(location).pathname),
        [marker],
      )
      const [top] = traceStack(stacks[marker]!, (location) =>
        maps.get(location),
      )
      expect(new URL(top!.original!.source, top!.location).href).toBe(
        new URL('/routes/index.tsx', origin).href,
      )
    })
  }
})

describe('rsbuild dev server', () => {
  test('the route module and every module derived from it map a throw to its line in the route file', async () => {
    const { tanstackRouter: tanstackRouterRspack } =
      await import('../../src/rspack')
    const server = await closeAtEnd(() =>
      createRsbuildDevServer({
        dir: appsDir,
        prefix: '.dev-source-maps-rsbuild-',
        browser: true,
        entry: 'main.tsx',
        files: {
          'main.tsx': `import { throws } from './probe'
;(window as any).__throws = throws()
`,
          'probe.ts': probe,
          'page-label.ts': pageLabel,
          'routes/__root.tsx': rootRoute,
          'routes/index.tsx': route,
        },
        config: { output: { sourceMap: { js: 'source-map' } } },
        plugins: ({ root }) => [
          pluginReact({ fastRefresh: false }),
          {
            name: 'dev-source-maps',
            setup(api) {
              api.modifyRspackConfig((config) => {
                config.plugins.push(
                  tanstackRouterRspack({
                    target: 'react',
                    autoCodeSplitting: true,
                    routesDirectory: path.join(root, 'routes'),
                    generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
                  }),
                )
              })
            },
          },
        ],
      }),
    )
    await server.settle()
    const page = await closeAtEnd(() => openPage(server.url!))
    await page.page.waitForFunction(() => (window as any).__throws, null, {
      timeout: 15_000,
    })
    const stacks = (await page.page.evaluate(
      () => (window as any).__throws,
    )) as Record<string, string | undefined>
    expectThrowsMapToRouteFile(
      stacks,
      await mapsOfFrames(stacks, server.url!),
      server.root,
      () => undefined,
    )
  })
})

/** The map (`sourceMappingURL`) of each module a frame of `stacks` names. */
async function mapsOfFrames(
  stacks: Record<string, string | undefined>,
  serverUrl: string,
) {
  const maps = new Map<string, AnySourceMap | undefined>()
  for (const location of new Set(
    Object.values(stacks).flatMap((stack) => frameLocations(stack ?? '')),
  )) {
    if (!location.startsWith(serverUrl)) {
      continue
    }
    const code = await (await fetch(location)).text()
    const mapping = [...code.matchAll(/[#@] sourceMappingURL=(\S+)\s*$/gm)].at(
      -1,
    )?.[1]
    maps.set(
      location,
      mapping === undefined
        ? undefined
        : mapping.startsWith('data:')
          ? inlineSourceMap(code)
          : await (await fetch(new URL(mapping, location))).json(),
    )
  }
  return maps
}

describe('webpack dev server', () => {
  // (webpack's namespace is the package's name: none, and a scoped one)
  test.each<{ name: string; packageJson: Record<string, string> }>([
    { name: 'no package name', packageJson: {} },
    {
      name: 'a scoped package name',
      packageJson: { 'package.json': `{ "name": "@scope/app" }` },
    },
  ])(
    'the route module and every module derived from it map a throw to its line in the route file ($name)',
    async ({ packageJson }) => {
      const app = await openWebpackHmrPage({
        devtool: 'source-map',
        files: {
          ...packageJson,
          'main.ts': `import { throws } from './probe'
void throws().then((stacks) => {
  ;(window as any).__throws = stacks
  document.getElementById('app')!.textContent = 'probe ready'
})
`,
          'probe.ts': probe,
          'page-label.ts': pageLabel,
          'routes/index.tsx': route,
        },
        ready: 'probe ready',
      })
      const stacks = (await app.page.page.evaluate(
        () => (window as any).__throws,
      )) as Record<string, string | undefined>
      // (webpack names a source `webpack://<namespace>/<path>`)
      const maps = await mapsOfFrames(stacks, app.url)
      for (const [location, map] of maps) {
        const sources = (map as { sources?: Array<string | null> } | undefined)
          ?.sources
        if (sources) {
          maps.set(location, {
            ...(map as object),
            sources: sources.map((source) =>
              source === null
                ? source
                : emittedSourcePath(source, location, app.root),
            ),
          } as AnySourceMap)
        }
      }
      expectThrowsMapToRouteFile(stacks, maps, app.root, () => undefined)
    },
  )
})
