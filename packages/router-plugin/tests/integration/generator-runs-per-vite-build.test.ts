/**
 * How often the route generator runs in a Vite build whose environments share
 * the app's plugins (`builder.sharedPlugins`, as Start sets it): once per
 * build, watch build or dev server; a later build or a watch build sees route
 * files added since. Vite 6 and 7 are aliased packages
 * (`@tanstack/compiler-vite-versions`).
 */
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { viteVersions } from '@tanstack/compiler-vite-versions'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { tanstackRouter } from '../../src/vite'
import { head, rootRoute } from '../build-harness'
import type { GeneratorPlugin } from '@tanstack/router-generator'
import type * as ViteModule from 'vite'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const versions = [
  { major: 8, load: () => import('vite') },
  ...viteVersions,
] as const

/** The Vite API these tests use, as every version has it. */
type Vite = Pick<typeof ViteModule, 'createBuilder' | 'createServer'>

const route = (path: string) =>
  `${head}export const Route = createFileRoute('${path}')({})\n`

/** What `builder.build` returns in watch mode, as every version has it. */
interface Watcher {
  on: (
    event: 'event',
    listener: (event: { code: string; error?: Error }) => void,
  ) => void
  close: () => Promise<void>
}

/** Watch-builds every environment; `ended(env)` settles at its next build's end. */
async function watchBuild(builder: ViteModule.ViteBuilder) {
  const waiting = new Map<
    string,
    Array<{ resolve: () => void; reject: (error: Error) => void }>
  >()
  const watchers: Array<Watcher> = []
  const close = async () => {
    await Promise.all(watchers.map((watcher) => watcher.close()))
  }
  const watch = async (
    name: string,
    environment: ViteModule.BuildEnvironment,
  ) => {
    const watcher = await closeAtEnd(
      async () => (await builder.build(environment)) as unknown as Watcher,
    )
    watchers.push(watcher)
    watcher.on('event', (event) => {
      if (event.code === 'END' || event.code === 'ERROR') {
        for (const { resolve, reject } of waiting.get(name)?.splice(0) ?? []) {
          if (event.code === 'END') {
            resolve()
          } else {
            reject(
              new Error(`the ${name} watch build failed`, {
                cause: event.error,
              }),
            )
          }
        }
      }
    })
  }
  const ended = (name: string) =>
    new Promise<void>((resolve, reject) => {
      waiting.set(name, [...(waiting.get(name) ?? []), { resolve, reject }])
    })
  for (const [name, environment] of Object.entries(builder.environments)) {
    const first = ended(name)
    await watch(name, environment)
    await first
  }
  return { ended, close }
}

/** The text of the files of `dir` (recursively). */
async function output(dir: string): Promise<string> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const texts = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        readFile(path.join(entry.parentPath, entry.name), 'utf8'),
      ),
  )
  return texts.join('\n')
}

/** The routes a generated tree file declares (`'/'`, `'/about'`). */
async function treeRoutes(root: string) {
  const tree = await readFile(path.join(root, 'routeTree.gen.ts'), 'utf8')
  return [
    ...new Set(Array.from(tree.matchAll(/^\s+path: '([^']*)'/gm), (m) => m[1])),
  ].sort()
}

/** Each app's config file calls its factory, as a `vite.config.ts` calls `tanstackRouter()`. */
const configFactories = new Map<string, () => ViteModule.InlineConfig>()
;(globalThis as Record<string, unknown>).__generatorRunsConfig = configFactories

/** An app with an index route; `generations` counts `onRouteTreeChanged` calls. */
async function routerApp(major: number) {
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: harnessDir,
        prefix: `.generator-runs-vite${major}-`,
        packageJson: { type: 'module' },
        files: {
          'routes/__root.tsx': rootRoute,
          'routes/index.tsx': route('/'),
          'entry.ts': `export { routeTree } from './routeTree.gen'\n`,
          'vite.config.mjs': '',
        },
      }),
    (opened) => opened.dispose(),
  )
  const configFile = path.join(app.root, 'vite.config.mjs')
  await writeFile(
    configFile,
    `export default globalThis.__generatorRunsConfig.get(${JSON.stringify(app.root)})()\n`,
  )
  let generations = 0
  const counter: GeneratorPlugin = {
    name: 'test:generations',
    onRouteTreeChanged: () => {
      generations++
    },
  }
  const plugins = () => [
    tanstackRouter({
      target: 'react',
      routesDirectory: path.join(app.root, 'routes'),
      generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
      plugins: [counter],
    }),
  ]
  configFactories.set(app.root, () => ({ plugins: plugins() }))
  onTestFinished(() => {
    configFactories.delete(app.root)
  })
  /** The build's config: client and SSR environments sharing the plugins. */
  const buildConfig = (
    extra: ViteModule.InlineConfig = {},
  ): ViteModule.InlineConfig => ({
    root: app.root,
    configFile,
    logLevel: 'silent',
    builder: { sharedPlugins: true },
    environments: {
      client: {
        build: {
          outDir: 'dist/client',
          rollupOptions: { input: path.join(app.root, 'entry.ts') },
        },
      },
      ssr: {
        build: { outDir: 'dist/ssr', ssr: path.join(app.root, 'entry.ts') },
      },
    },
    build: { rollupOptions: { external: [/^@tanstack\//] } },
    ...extra,
  })
  return {
    root: app.root,
    configFile,
    plugins,
    buildConfig,
    generations: () => generations,
  }
}

describe.each(versions)('Vite $major', ({ major, load }) => {
  const vite = async () => (await load()) as unknown as Vite

  test('a build whose config file gives the plugins generates the route tree once', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    await (await createBuilder(app.buildConfig())).buildApp()
    expect(app.generations()).toBe(1)
    expect(await treeRoutes(app.root)).toEqual(['/'])
  })

  test('environments built by hand are one build: one generation', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    const builder = await createBuilder(app.buildConfig())
    await builder.build(builder.environments.client!)
    await builder.build(builder.environments.ssr!)
    expect(app.generations()).toBe(1)
  })

  test('a watch build generates the route tree once before its first builds', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    const builder = await createBuilder(
      app.buildConfig({
        build: { watch: {}, rollupOptions: { external: [/^@tanstack\//] } },
      }),
    )
    await watchBuild(builder)
    expect(app.generations()).toBe(1)
    expect(await treeRoutes(app.root)).toEqual(['/'])
  })

  // The first row also closes the watchers: a route file created afterwards
  // joins no tree.
  test.each([
    {
      plugins: 'the config file',
      watch: 'the top level',
      inline: false,
      closing: ', and no longer once its watchers closed',
    },
    {
      plugins: 'the config file',
      watch: 'each environment',
      inline: false,
      closing: '',
    },
    {
      plugins: 'inline plugins',
      watch: 'the top level',
      inline: true,
      closing: '',
    },
  ])(
    'a watch build with $plugins, watching at $watch, follows a route file created while it watches$closing',
    async ({ watch, inline, closing }) => {
      const { createBuilder } = await vite()
      const app = await routerApp(major)
      const config = app.buildConfig({
        build: {
          ...(watch === 'the top level' && { watch: {} }),
          rollupOptions: { external: [/^@tanstack\//] },
        },
        ...(inline && { configFile: false, plugins: app.plugins() }),
      })
      if (watch === 'each environment') {
        for (const environment of Object.values(config.environments!)) {
          environment.build!.watch = {}
        }
      }
      const { ended, close } = await watchBuild(await createBuilder(config))
      if (!inline) {
        expect(app.generations()).toBe(1)
      }
      const rebuilt = Promise.all([ended('client'), ended('ssr')])
      const written = Date.now()
      await writeFile(
        path.join(app.root, 'routes/later.tsx'),
        `${head}export const Route = createFileRoute('/later')({ loader: () => 'MARK_LATER' })\n`,
      )
      // (bounded: without a rebuild, the tree and output below tell)
      await Promise.race([
        rebuilt,
        new Promise((resolve) => setTimeout(resolve, 20_000)),
      ])
      const reaction = Date.now() - written
      expect(await treeRoutes(app.root)).toEqual(['/', '/later'])
      expect(await output(path.join(app.root, 'dist/client'))).toContain(
        'MARK_LATER',
      )
      expect(await output(path.join(app.root, 'dist/ssr'))).toContain(
        'MARK_LATER',
      )
      if (!closing) {
        return
      }
      await close()
      await writeFile(
        path.join(app.root, 'routes/closed.tsx'),
        route('/closed'),
      )
      // Nothing reacting cannot be awaited: watched at least three times as
      // long as the open watchers took to rebuild the route above
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1_000, 3 * reaction)),
      )
      expect(await treeRoutes(app.root)).toEqual(['/', '/later'])
    },
  )

  // The bundler's watcher reports the delete as the generator's own does: its
  // rebuild waits for the generation, and both events are one generation.
  test('a watch build follows a route file deleted while it watches, in one generation and without a failed rebuild', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    const about = path.join(app.root, 'routes/about.tsx')
    await writeFile(about, route('/about'))
    const { ended } = await watchBuild(
      await createBuilder(
        app.buildConfig({
          build: { watch: {}, rollupOptions: { external: [/^@tanstack\//] } },
        }),
      ),
    )
    expect(await treeRoutes(app.root)).toEqual(['/', '/about'])
    const generations = app.generations()

    const rebuilt = Promise.all([ended('client'), ended('ssr')])
    await rm(about)
    await rebuilt
    expect(await treeRoutes(app.root)).toEqual(['/'])
    expect(app.generations()).toBe(generations + 1)
  })

  // The route set decides a module's compile: a module the build already
  // holds, unchanged, is compiled again when a virtual route config edit makes
  // it a route (split) or no longer one (whole again). Rollup's watch cache
  // (Vite 6/7) reused an unchanged module's transform.
  // (behind another router plugin: Rollup takes the first plugin's answer)
  test.each([
    { edit: 'makes it a route', before: false, behind: false },
    { edit: 'makes it no route', before: true, behind: false },
    {
      edit: 'makes it a route, behind another router plugin',
      before: false,
      behind: true,
    },
  ])(
    'a watch build compiles a module the build holds again when the virtual route config $edit',
    async ({ before, behind }) => {
      const { createBuilder } = await vite()
      const routeConfig = (about: boolean) =>
        `import { index, rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [index('index.tsx')${about ? `, route('/about', 'about.tsx')` : ''}])
`
      const app = await closeAtEnd(
        () =>
          createApp({
            dir: harnessDir,
            prefix: `.generator-runs-vite${major}-route-config-`,
            packageJson: { type: 'module' },
            symlinks: workspacePackageLinks(['@tanstack/virtual-file-routes']),
            files: {
              'routes.ts': routeConfig(before),
              'routes/__root.tsx': rootRoute,
              'routes/index.tsx': route('/'),
              'widget/__root.tsx': rootRoute,
              'widget/index.tsx': route('/'),
              'routes/about.tsx': `${head}export const Route = createFileRoute('/about')({
  component: About,
})
function About() {
  return 'MARK_ABOUT'
}
`,
              'entry.ts': `import { routeTree } from './routeTree.gen'
import { Route as about } from './routes/about'
console.log('MARK_ENTRY', routeTree, about)
`,
            },
          }),
        (opened) => opened.dispose(),
      )
      const builder = await createBuilder({
        root: app.root,
        configFile: false,
        logLevel: 'silent',
        plugins: [
          ...(behind
            ? [
                tanstackRouter({
                  target: 'react',
                  routesDirectory: path.join(app.root, 'widget'),
                  generatedRouteTree: path.join(app.root, 'widgetTree.gen.ts'),
                  autoCodeSplitting: true,
                }),
              ]
            : []),
          tanstackRouter({
            target: 'react',
            routesDirectory: path.join(app.root, 'routes'),
            generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
            virtualRouteConfig: path.join(app.root, 'routes.ts'),
            autoCodeSplitting: true,
          }),
        ],
        environments: {
          client: {
            build: {
              outDir: 'dist/client',
              watch: {},
              minify: false,
              rollupOptions: {
                input: path.join(app.root, 'entry.ts'),
                external: [/^@tanstack\//],
              },
            },
          },
        },
      })
      const { ended } = await watchBuild(builder)
      /** Whether the client output holds About in a chunk of its own. */
      const split = async () => {
        const dir = path.join(app.root, 'dist/client')
        const entries = await readdir(dir, {
          recursive: true,
          withFileTypes: true,
        })
        const texts = await Promise.all(
          entries
            .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
            .map((entry) =>
              readFile(path.join(entry.parentPath, entry.name), 'utf8'),
            ),
        )
        const holding = texts.filter((text) => text.includes('MARK_ABOUT'))
        return (
          holding.length > 0 &&
          holding.every((text) => !text.includes('MARK_ENTRY'))
        )
      }
      expect(await split()).toBe(before)
      const rebuilt = ended('client')
      await writeFile(path.join(app.root, 'routes.ts'), routeConfig(!before))
      await rebuilt
      expect(await split()).toBe(!before)
    },
  )

  // Rollup (Vite 6/7) asks the plugins in order whether to transform an
  // unchanged module again, and takes the first answer: a plugin of the app
  // after the router decides for a module that is no route.
  test('a watch build lets a later plugin transform an unchanged module again', async () => {
    const { createBuilder } = await vite()
    const app = await closeAtEnd(
      () =>
        createApp({
          dir: harnessDir,
          prefix: `.generator-runs-vite${major}-later-plugin-`,
          packageJson: { type: 'module' },
          files: {
            'routes/__root.tsx': rootRoute,
            'routes/index.tsx': route('/'),
            'stamp.ts': 'export const stamp = __STAMP__\n',
            'other.ts': 'export const other = 1\n',
            'entry.ts': `import { routeTree } from './routeTree.gen'
import { stamp } from './stamp'
import { other } from './other'
console.log(routeTree, stamp, other)
`,
          },
        }),
      (opened) => opened.dispose(),
    )
    let stamp = 'MARK_STAMP_1'
    const stamping: ViteModule.Plugin = {
      name: 'test:stamp',
      transform(code, id) {
        return id.endsWith('/stamp.ts')
          ? code.replace('__STAMP__', JSON.stringify(stamp))
          : null
      },
      shouldTransformCachedModule({ id }) {
        return id.endsWith('/stamp.ts') || null
      },
    }
    const builder = await createBuilder({
      root: app.root,
      configFile: false,
      logLevel: 'silent',
      plugins: [
        tanstackRouter({
          target: 'react',
          routesDirectory: path.join(app.root, 'routes'),
          generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
        }),
        stamping,
      ],
      environments: {
        client: {
          build: {
            outDir: 'dist/client',
            watch: {},
            minify: false,
            rollupOptions: {
              input: path.join(app.root, 'entry.ts'),
              external: [/^@tanstack\//],
            },
          },
        },
      },
    })
    const { ended } = await watchBuild(builder)
    expect(await output(path.join(app.root, 'dist/client'))).toContain(
      'MARK_STAMP_1',
    )
    stamp = 'MARK_STAMP_2'
    const rebuilt = ended('client')
    await writeFile(
      path.join(app.root, 'other.ts'),
      'export const other = 2\n',
    )
    await rebuilt
    expect(await output(path.join(app.root, 'dist/client'))).toContain(
      'MARK_STAMP_2',
    )
  })

  test('a dev server generates the route tree once', async () => {
    const { createServer } = await vite()
    const app = await routerApp(major)
    await closeAtEnd(() =>
      createServer({
        root: app.root,
        configFile: app.configFile,
        logLevel: 'silent',
        server: { middlewareMode: true, ws: false },
      }),
    )
    expect(app.generations()).toBe(1)
  })

  test('a second build from the config file generates the routes added since the first', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    await (await createBuilder(app.buildConfig())).buildApp()
    await writeFile(path.join(app.root, 'routes/about.tsx'), route('/about'))
    await (await createBuilder(app.buildConfig())).buildApp()
    expect(await treeRoutes(app.root)).toEqual(['/', '/about'])
  })

  test('builds given the same plugin objects inline print a generator warning once each', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    await writeFile(
      path.join(app.root, 'routes/about.tsx'),
      `${head}const id = '/about'\nexport const Route = createFileRoute(id)({})\n`,
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    onTestFinished(() => warn.mockRestore())
    const printed = () =>
      warn.mock.calls.filter((args) =>
        String(args[0]).includes('not a string literal'),
      ).length
    const config = app.buildConfig({
      configFile: false,
      plugins: app.plugins(),
    })
    await (await createBuilder(config)).buildApp()
    expect(printed()).toBe(1)
    await (await createBuilder(config)).buildApp()
    expect(printed()).toBe(2)
  })

  test('a second build given the same plugin objects inline generates the routes added since the first', async () => {
    const { createBuilder } = await vite()
    const app = await routerApp(major)
    // a program's own builds: no config file, one plugin array for both
    const config = app.buildConfig({
      configFile: false,
      plugins: app.plugins(),
    })
    await (await createBuilder(config)).buildApp()
    await writeFile(path.join(app.root, 'routes/about.tsx'), route('/about'))
    await (await createBuilder(config)).buildApp()
    expect(await treeRoutes(app.root)).toEqual(['/', '/about'])
  })
})
