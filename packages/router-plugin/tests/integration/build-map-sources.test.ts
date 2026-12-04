/**
 * The emitted maps of a split route name the route file once, without the
 * compiler's query (DECISIONS D3), hold its text as written and map the split
 * component's code to its line, on every bundler.
 */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { expect, test } from 'vitest'
import { viteVersions } from '@tanstack/compiler-vite-versions'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import {
  emittedMaps,
  emittedSourcePath,
  expectNamesFileOnce,
  originalPositionOf,
  positionAt,
  tokenOffsets,
} from '@tanstack/compiler-test-utils/source-maps'
import { tanstackRouter } from '../../src/vite'
import { tanstackRouter as rspackRouter } from '../../src/rspack'
import { tanstackRouter as webpackRouter } from '../../src/webpack'
import {
  build,
  buildWithRsbuild,
  clientMountEntry,
  routeApp,
  routeHead,
} from '../build-harness'

const route = `${routeHead()}import { label } from '../lib/label'
const shared = { label }
function Page() {
  return <p>{'MARK_PAGE ' + shared.label}</p>
}
export const Route = createFileRoute('/')({
  loader: () => shared,
  component: Page,
})
`

const files = routeApp(route, {
  env: 'client',
  files: { 'lib/label.ts': `export const label = 'MARK_LABEL'\n` },
})

async function expectRouteFileNamedOnce(root: string, outDir: string) {
  const routeFile = path.join(root, 'routes/index.tsx')
  const maps = await emittedMaps(outDir)
  expectNamesFileOnce(maps, root, routeFile, route)
  const page = maps.find(({ code }) => code.includes('MARK_PAGE '))
  expect(page, 'the chunk of the split component').toBeDefined()
  const original = originalPositionOf(
    page!.map,
    positionAt(page!.code, page!.code.indexOf('MARK_PAGE ')),
  )
  expect(original && emittedSourcePath(original.source, page!.file, root)).toBe(
    routeFile,
  )
  expect(original?.line).toBe(
    positionAt(route, tokenOffsets(route, { string: 'MARK_PAGE ' })[0]!).line,
  )
}

const builds = [
  { bundler: 'vite', mode: 'production' },
  { bundler: 'rspack', mode: 'production' },
  { bundler: 'rspack', mode: 'development' },
  { bundler: 'webpack', mode: 'production' },
  { bundler: 'webpack', mode: 'development' },
] as const

test.each(builds)(
  'a $bundler $mode build names the route file once in every map',
  async ({ bundler, mode }) => {
    const app = await build({
      bundler,
      env: 'client',
      mode,
      minify: false,
      sourcemap: true,
      files,
    })
    expect(app.where('MARK_PAGE ')).toBe('lazy')
    await expectRouteFileNamedOnce(app.root, app.outDir)
  },
)

test.each(['rspack', 'webpack'] as const)(
  'a %s development build with an asset named level.map keeps it, and names the route file once in every map',
  async (bundler) => {
    const level = '// Game map\n{\n"classname" "worldspawn"\n}\n'
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files: {
        ...files,
        'level.map': level,
        'entry.ts': `${clientMountEntry}import level from './level.map'\nexport { level }\n`,
      },
      configure: (options) => {
        ;(options.module as { rules: Array<unknown> }).rules.push({
          test: /\.map$/,
          include: options.context,
          type: 'asset/resource',
          generator: { filename: 'level.map' },
        })
      },
    })
    expect(await readFile(path.join(app.outDir, 'level.map'), 'utf8')).toBe(
      level,
    )
    await expectRouteFileNamedOnce(app.root, app.outDir)
  },
)

/** A `devtoolModuleFilenameTemplate` naming route files apart. */
function routesApart(info: {
  resourcePath: string
  absoluteResourcePath: string
}) {
  return info.resourcePath.includes('routes/')
    ? `app://routes/${info.resourcePath}`
    : info.absoluteResourcePath
}

/** Every source of `maps` naming the route file (`file`) holds `text`; one does. */
function expectRouteText(
  maps: Awaited<ReturnType<typeof emittedMaps>>,
  text: string,
  file = 'routes/index.tsx',
) {
  const named = maps.flatMap(({ map }) =>
    map.sources.flatMap((source, i) =>
      source && `/${source.split('?')[0]}`.endsWith(`/${file}`)
        ? [{ source, content: map.sourcesContent?.[i] ?? null }]
        : [],
    ),
  )
  expect(named.length, 'a source names the route file').toBeGreaterThan(0)
  for (const { source, content } of named) {
    expect(content, source).toBe(text)
  }
}

const templates = [
  { name: 'the string [resource-path]', template: '[resource-path]' },
  {
    name: 'a function naming app://bundle/<path>',
    template: (info: { resourcePath: string }) =>
      `app://bundle/${info.resourcePath}`,
  },
  {
    name: 'a function naming route files apart',
    template: routesApart,
  },
  {
    name: "a function keyed on the module's loaders",
    template: (info: {
      loaders: string
      resourcePath: string
      absoluteResourcePath: string
    }) =>
      info.loaders
        ? `app://loaded/${info.resourcePath}`
        : info.absoluteResourcePath,
  },
]
const templateBuilds = (['rspack', 'webpack'] as const).flatMap((bundler) =>
  templates.map((t) => ({ bundler, ...t })),
)

test.each(templateBuilds)(
  'a $bundler development build whose source names are $name holds the route text in every map',
  async ({ bundler, template }) => {
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files,
      configure: (options) => {
        ;(
          options.output as Record<string, unknown>
        ).devtoolModuleFilenameTemplate = template
      },
    })
    expect(app.where('MARK_PAGE ')).toBe('lazy')
    const maps = await emittedMaps(app.outDir)
    expectRouteText(maps, route)
    const page = maps.find(({ code }) => code.includes('MARK_PAGE '))
    const original = originalPositionOf(
      page!.map,
      positionAt(page!.code, page!.code.indexOf('MARK_PAGE ')),
    )
    expect(original?.source.split('?')[0]).toMatch(/routes\/index\.tsx$/)
    expect(original?.line).toBe(
      positionAt(route, tokenOffsets(route, { string: 'MARK_PAGE ' })[0]!).line,
    )
  },
)

test.each(
  (['rspack', 'webpack'] as const).flatMap((bundler) =>
    ['app-[name]', 'dashboard-[fullhash:8]'].map((namespace) => ({
      bundler,
      namespace,
    })),
  ),
)(
  'a $bundler development build with devtoolNamespace $namespace holds the route text in every map',
  async ({ bundler, namespace }) => {
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files,
      configure: (options) => {
        ;(options.output as Record<string, unknown>).devtoolNamespace =
          namespace
      },
    })
    expect(app.where('MARK_PAGE ')).toBe('lazy')
    expectRouteText(await emittedMaps(app.outDir), route)
  },
)

test.each(['rspack', 'webpack'] as const)(
  'a %s development watch build whose source names differ per directory holds the edited route text in every map',
  async (bundler) => {
    const edited = route.replace("'MARK_PAGE '", "'MARK_PAGE_V2 '")
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files,
      rebuildAfter: { 'routes/index.tsx': edited },
      configure: (options) => {
        ;(
          options.output as Record<string, unknown>
        ).devtoolModuleFilenameTemplate = routesApart
      },
    })
    expect(app.where('MARK_PAGE_V2 ')).toBe('lazy')
    expectRouteText(await emittedMaps(app.outDir), edited)
  },
)

test.each(['rspack', 'webpack'] as const)(
  'a %s development build of two routers, a plugin instance each, holds each route text in every map',
  async (bundler) => {
    const widget = route.replaceAll('MARK_PAGE ', 'MARK_WIDGET ')
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files: {
        ...files,
        'widget-routes/__root.tsx': files['routes/__root.tsx']!,
        'widget-routes/index.tsx': widget,
        'entry.ts': `${files['entry.ts']}export { Route as Widget } from './widget-routes/index'\n`,
      },
      routerPlugins: (config) => {
        const router = bundler === 'rspack' ? rspackRouter : webpackRouter
        return [
          router(config),
          router({
            ...config,
            routesDirectory: path.join(
              path.dirname(config.routesDirectory!),
              'widget-routes',
            ),
            generatedRouteTree: path.join(
              path.dirname(config.routesDirectory!),
              'widgetTree.gen.ts',
            ),
          }),
        ]
      },
    })
    expect(app.where('MARK_PAGE ')).toBe('lazy')
    expect(app.where('MARK_WIDGET ')).toBe('lazy')
    const maps = await emittedMaps(app.outDir)
    expectRouteText(maps, route)
    expectRouteText(maps, widget, 'widget-routes/index.tsx')
  },
)

test.each(['rspack', 'webpack'] as const)(
  'a %s development build holds the text an earlier loader gives each query variant of the route file',
  async (bundler) => {
    const variant = (query: string) =>
      route.replace("'MARK_PAGE '", `'MARK_PAGE_${query} '`)
    const app = await build({
      bundler,
      env: 'client',
      mode: 'development',
      minify: false,
      sourcemap: true,
      files: {
        ...files,
        'query-loader.cjs': `module.exports = function (source) {
  return source.replace("'MARK_PAGE '", "'MARK_PAGE_" + this.resourceQuery.slice(1) + " '")
}
`,
        // (a chunk each: one chunk's map names the file once)
        'entry.ts': `${files['entry.ts']}export const one = () => import('./routes/index.tsx?one')
export const two = () => import('./routes/index.tsx?two')
`,
      },
      configure: (options) => {
        ;(options.module as { rules: Array<unknown> }).rules.push({
          test: /index\.tsx$/,
          resourceQuery: /^\?(one|two)$/,
          enforce: 'pre',
          use: [path.join(options.context as string, 'query-loader.cjs')],
        })
      },
    })
    const texts = (await emittedMaps(app.outDir)).flatMap(({ map }) =>
      map.sources.flatMap((source, i) =>
        source && source.split('?')[0]!.endsWith('routes/index.tsx')
          ? [map.sourcesContent?.[i] ?? null]
          : [],
      ),
    )
    expect(new Set(texts)).toEqual(
      new Set([route, variant('one'), variant('two')]),
    )
  },
)

// Rspack's development devtool (`cheap-module-source-map`) is a default it
// applies after the plugins: the maps are filled there too, so a module's
// map carries no text and an edit of the component leaves the route module
// out of the hot update
test('an Rspack development watch with the default devtool: a component edit hot-updates the split chunk only', async () => {
  const { rspack } = await import('@rsbuild/core')
  let outDir: string | undefined
  await build({
    bundler: 'rspack',
    env: 'client',
    mode: 'development',
    minify: false,
    files,
    rebuildAfter: {
      'routes/index.tsx': route.replace("'MARK_PAGE '", "'MARK_PAGE_V2 '"),
    },
    configure: (options) => {
      delete options.devtool
      // (kept, and apart from the chunks the harness reads)
      Object.assign(options.output as object, {
        clean: false,
        hotUpdateChunkFilename: '[id].[fullhash].hot-update.js',
      })
      ;(options.plugins as Array<unknown>).push(
        new rspack.HotModuleReplacementPlugin(),
      )
      outDir = (options.output as { path: string }).path
    },
  })
  const updates = (await readdir(outDir!)).filter((f) =>
    f.endsWith('.hot-update.js'),
  )
  const updated = await Promise.all(
    updates.map(async (f) => [
      ...(await readFile(path.join(outDir!, f), 'utf8')).matchAll(
        /^"([^"]+)"/gm,
      ),
    ]),
  )
  const modules = updated.flat().map((m) => m[1])
  expect(modules).toContain('./routes/index.tsx?tsr-split=component')
  expect(modules).not.toContain('./routes/index.tsx')
})

/** Builds the route with `vite` (any major), unminified, with maps. */
async function viteBuild(
  vite: { build: (config: never) => Promise<unknown> },
  output: Record<string, unknown> = {},
) {
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: path.dirname(fileURLToPath(import.meta.url)),
        prefix: '.map-sources-vite-',
        files,
        packageJson: { type: 'module' },
      }),
    (opened) => opened.dispose(),
  )
  const outDir = path.join(app.root, 'dist')
  await vite.build({
    root: app.root,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
        routesDirectory: path.join(app.root, 'routes'),
        generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
      }),
    ],
    esbuild: { jsx: 'automatic' },
    build: {
      outDir,
      minify: false,
      sourcemap: true,
      rollupOptions: {
        input: path.join(app.root, 'entry.ts'),
        preserveEntrySignatures: 'exports-only',
        external: [/^react/, /^@tanstack\//],
        output,
      },
    },
  } as never)
  return { root: app.root, outDir }
}

test('a Vite 7 build names the route file once in every map', async () => {
  const vite = await viteVersions.find((v) => v.major === 7)!.load()
  const { root, outDir } = await viteBuild(vite)
  await expectRouteFileNamedOnce(root, outDir)
})

test('a Vite build with its own sourcemapPathTransform names the route file once, through it', async () => {
  const vite = await import('vite')
  const seen: Array<string> = []
  const { outDir } = await viteBuild(vite, {
    sourcemapPathTransform: (source: string) => {
      seen.push(source)
      return `${source}?from-app`
    },
  })
  const routeSources = seen.filter((s) => s.includes('routes/index.tsx'))
  expect(routeSources.length).toBeGreaterThan(0)
  for (const source of routeSources) {
    expect(source).not.toContain('?')
  }
  const named = (await emittedMaps(outDir)).flatMap(({ map }) =>
    map.sources.filter((s) => s?.includes('routes/index.tsx')),
  )
  expect(named.length).toBeGreaterThan(0)
  for (const source of named) {
    expect(source).toMatch(/routes\/index\.tsx\?from-app$/)
  }
})

test('an Rsbuild build names the route file once in every map', async () => {
  const app = await buildWithRsbuild({
    files,
    rsbuildConfig: { output: { sourceMap: { js: 'source-map' } } },
  })
  await expectRouteFileNamedOnce(app.root, app.outDir)
})
