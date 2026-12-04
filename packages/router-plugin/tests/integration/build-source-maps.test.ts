/**
 * Source maps of client builds point at the route file as written: a throw in
 * a split component, the route module or a shared module maps to its line
 * (and, unminified, column), through composed maps too (SPEC G6, §5.14).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import { originalFrameOf } from '@tanstack/compiler-test-utils/build-harness'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import { positionAt } from '@tanstack/compiler-test-utils/source-maps'
import { tanstackRouter as tanstackRouterVite } from '../../src/vite'
import { build, routeApp, routeHead } from '../build-harness'
import type { Bundler } from '@tanstack/compiler-test-utils/build-harness'
import type { RouterPluginOptions } from '../build-harness'

const appsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const route = `${routeHead()}import { label } from '../lib/label'
const shared = { label }
function Page(): never {
  throw new Error('MARK_PAGE_THROW ' + shared.label)
}
export const Route = createFileRoute('/')({
  loader: () => shared,
  component: Page,
})
`

/** Mounts a component and returns the stack of the error it threw. */
const mountEntry = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
export * from './routes/index'
export async function mountError(component: any) {
  await component.preload?.()
  let stack: string | undefined
  const root = createRoot(document.getElementById('root')!, {
    onUncaughtError: (error: unknown) => {
      stack = (error as Error).stack
    },
  })
  flushSync(() => root.render(createElement(component)))
  return stack
}
`

/** 1-based position of the first `new Error(` in `code`. */
function thrownAt(code: string) {
  const { line, column } = positionAt(code, code.indexOf('new Error('))
  return { line, column: column + 1 }
}

/** The innermost frame maps to the throw in `source` (the column unless minified). */
function expectFrameAtThrow(
  app: Parameters<typeof originalFrameOf>[0],
  stack: unknown,
  source: string,
  { minify }: { minify: boolean },
) {
  const { file, line, column, text } =
    originalFrameOf(app, stack as string) ?? {}
  const expected = thrownAt(source)
  expect(
    minify ? { file, line, text } : { file, line, column, text },
    `the frame of ${String(stack).split('\n')[1]?.trim()}`,
  ).toEqual(
    minify
      ? { file: 'routes/index.tsx', line: expected.line, text: source }
      : { file: 'routes/index.tsx', ...expected, text: source },
  )
}

const builds = [
  { name: 'minified', minify: true },
  { name: 'unminified', minify: false },
]

async function expectThrowMapsToRouteFile(
  bundler: Bundler,
  options: {
    minify: boolean
    mode?: 'development'
    routerPlugins?: (config: RouterPluginOptions) => Array<unknown>
  },
) {
  const app = await build({
    bundler,
    env: 'client',
    mode: options.mode,
    minify: options.minify,
    sourcemap: true,
    routerPlugins: options.routerPlugins,
    files: routeApp(route, {
      env: 'client',
      files: {
        'lib/label.ts': `export const label = 'MARK_LABEL'\n`,
        'entry.ts': mountEntry,
      },
    }),
  })
  expect(app.where('MARK_PAGE_THROW')).toBe('lazy')
  const { result: stack } = await app.run(
    'return await entry.mountError(entry.Route.options.component)',
  )
  expect(stack).toMatch(/MARK_PAGE_THROW MARK_LABEL/)
  expectFrameAtThrow(app, stack, route, options)
}

const moduleThrows = [
  {
    name: 'the route module (an unsplit loader)',
    route: `${routeHead()}function Page() {
  return <p>page</p>
}
export const Route = createFileRoute('/')({
  loader: () => {
    throw new Error('MARK_LOADER_THROW')
  },
  component: Page,
})
`,
    marker: 'MARK_LOADER_THROW',
  },
  {
    name: 'a function the loader and the split component share',
    route: `${routeHead()}import { label } from '../lib/label'
function fail(): never {
  throw new Error('MARK_SHARED_THROW ' + label)
}
function Page() {
  return <p>{typeof fail}</p>
}
export const Route = createFileRoute('/')({
  loader: () => fail(),
  component: Page,
})
`,
    marker: 'MARK_SHARED_THROW',
  },
]

async function expectModuleThrowMapsToRouteFile(
  bundler: Bundler,
  source: string,
  marker: string,
) {
  if (bundler === 'vite') {
    await expectModuleThrowMapsToRouteFileVite(source, marker)
    return
  }
  const app = await build({
    bundler,
    env: 'client',
    minify: false,
    sourcemap: true,
    files: routeApp(source, {
      env: 'client',
      files: {
        'lib/label.ts': `export const label = 'MARK_LABEL'\n`,
        'entry.ts': `export * from './routes/index'\n`,
      },
    }),
  })
  const { result: stack } = await app.run(
    `try { entry.Route.options.loader() } catch (error) { return error.stack }`,
  )
  expect(stack).toMatch(marker)
  expectFrameAtThrow(app, stack, source, { minify: false })
}

describe('vite', () => {
  test.each(builds)(
    'a throw in a split component maps to its line in the route file ($name)',
    (options) => expectThrowMapsToRouteFile('vite', options),
  )

  // Babel erases TypeScript before the router plugin: the maps compose.
  test('a throw in a split component maps to its line in the route file through the map of a plugin before the router plugin (unminified)', async () => {
    const [{ default: babel }, { tanstackRouter }] = await Promise.all([
      import('@rolldown/plugin-babel'),
      import('../../src/vite'),
    ])
    // @ts-expect-error -- the preset ships no type declarations
    const { default: typescript } = await import('@babel/preset-typescript')
    await expectThrowMapsToRouteFile('vite', {
      minify: false,
      routerPlugins: (config) => [
        babel({
          presets: [[typescript, { allExtensions: true, isTSX: true }]],
        }),
        tanstackRouter(config),
      ],
    })
  })

  test.each(moduleThrows)(
    'a throw in $name maps to its line and column in the route file',
    ({ route: source, marker }) =>
      expectModuleThrowMapsToRouteFile('vite', source, marker),
  )
})

describe.each(['solid', 'vue'] as const)('vite, %s', (framework) => {
  const frameworkRoute = `${routeHead(framework)}function Page() {
  ;(globalThis as any).__stack = new Error('MARK_PAGE_STACK').stack
  return <p>page</p>
}
export const Route = createFileRoute('/')({ component: Page })
`
  test('a frame in a split component maps to its line and column in the route file (unminified)', async () => {
    const app = await build({
      bundler: 'vite',
      env: 'client',
      framework,
      minify: false,
      sourcemap: true,
      files: routeApp(frameworkRoute, { env: 'client', framework }),
    })
    expect(app.where('MARK_PAGE_STACK')).toBe('lazy')
    const { result: stack } = await app.run(
      'await entry.mount(entry.Route.options.component)\nreturn globalThis.__stack',
    )
    expect(stack).toMatch(/MARK_PAGE_STACK/)
    expectFrameAtThrow(app, stack, frameworkRoute, { minify: false })
  })
})

describe.each(['rspack', 'webpack'] as const)('%s', (bundler) => {
  test.each(builds)(
    'a throw in a split component maps to its line in the route file ($name)',
    (options) => expectThrowMapsToRouteFile(bundler, options),
  )

  test('a throw in a split component maps to its line in the route file (development build)', () =>
    expectThrowMapsToRouteFile(bundler, {
      minify: false,
      mode: 'development',
    }))

  test.each(moduleThrows)(
    'a throw in $name maps to its line and column in the route file',
    ({ route: source, marker }) =>
      expectModuleThrowMapsToRouteFile(bundler, source, marker),
  )

  test('a throw in the route module maps to its line in the route file through an index map an earlier loader passes', async () => {
    const source = `${routeHead()}export const Route = createFileRoute('/')({
  loader: () => {
    throw new Error('MARK_LOADER_THROW')
  },
  component: () => <p>page</p>,
})
`
    const app = await build({
      bundler,
      env: 'client',
      minify: false,
      sourcemap: true,
      files: routeApp(source, {
        env: 'client',
        files: {
          'entry.ts': `export * from './routes/index'\n`,
          'index-map-loader.cjs': `module.exports = function (code) {
  const lines = code.split('\\n')
  const mappings = lines.map((_, i) => (i === 0 ? 'AAAA' : 'AACA')).join(';')
  const map = {
    version: 3,
    sources: [this.resourcePath],
    sourcesContent: [code],
    names: [],
    mappings,
  }
  this.callback(null, code, {
    version: 3,
    sections: [{ offset: { line: 0, column: 0 }, map }],
  })
}
`,
        },
      }),
      configure: (options) => {
        const rules = (options.module as { rules: Array<unknown> }).rules
        rules.push({
          test: /routes[\\/]index\.tsx$/,
          enforce: 'pre',
          loader: path.join(options.context as string, 'index-map-loader.cjs'),
        })
      },
    })
    const { result: stack } = await app.run(
      `try { entry.Route.options.loader() } catch (error) { return error.stack }`,
    )
    expect(stack).toMatch('MARK_LOADER_THROW')
    const { line } = originalFrameOf(app, stack as string) ?? {}
    expect(line).toBe(
      source.slice(0, source.indexOf('new Error(')).split('\n').length,
    )
  })

  // These bundlers' maps count lines at LF only, as editors do.
  test('a throw below a raw line separator in a string maps to its line and column in the route file', async () => {
    const source = `${routeHead()}function Page() {
  return <p>{'MARK_LS \u2028 text'}</p>
}
export const Route = createFileRoute('/')({
  loader: () => {
    throw new Error('MARK_LOADER_THROW')
  },
  component: Page,
})
`
    const app = await build({
      bundler,
      env: 'client',
      minify: false,
      sourcemap: true,
      files: routeApp(source, {
        env: 'client',
        files: { 'entry.ts': `export * from './routes/index'\n` },
      }),
    })
    const { result: stack } = await app.run(
      `try { entry.Route.options.loader() } catch (error) { return error.stack }`,
    )
    expect(stack).toMatch('MARK_LOADER_THROW')
    const { line, column } = originalFrameOf(app, stack as string) ?? {}
    const offset = source.indexOf('new Error(')
    const lineStart = source.lastIndexOf('\n', offset) + 1
    expect({ line, column }).toEqual({
      line: source.slice(0, offset).split('\n').length,
      column: offset - lineStart + 1,
    })
  })
})

/** `expectModuleThrowMapsToRouteFile` through `vite build` of the plugin host. */
async function expectModuleThrowMapsToRouteFileVite(
  source: string,
  marker: string,
) {
  const host = await closeAtEnd(() =>
    createPluginHost({
      dir: appsDir,
      prefix: '.build-source-maps-',
      serve: false,
      files: routeApp(source, {
        env: 'client',
        files: {
          'lib/label.ts': `export const label = 'MARK_LABEL'\n`,
          'entry.ts': `export * from './routes/index'\n`,
        },
      }),
      plugins: () => [
        tanstackRouterVite({
          target: 'react',
          autoCodeSplitting: true,
          routesDirectory: './routes',
          generatedRouteTree: './routeTree.gen.ts',
        }),
        react(),
      ],
    }),
  )
  const built = await host.build({
    config: {
      build: {
        minify: false,
        sourcemap: true,
        rollupOptions: {
          input: 'entry.ts',
          preserveEntrySignatures: 'exports-only',
          output: { entryFileNames: 'entry.mjs' },
        },
      },
    },
  })
  const app = await built.describe('client')
  const { result: stack } = await app.run(
    `try { entry.Route.options.loader() } catch (error) { return error.stack }`,
  )
  expect(stack).toMatch(marker)
  expectFrameAtThrow(
    {
      root: host.root,
      outDir: built.environments.client!.outDir,
      chunks: built.environments.client!.chunks,
    },
    stack,
    source,
    { minify: false },
  )
}
