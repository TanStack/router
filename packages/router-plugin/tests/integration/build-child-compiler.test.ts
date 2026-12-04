/**
 * Route modules a webpack or Rspack child compiler builds (as worker plugins
 * do: `createChildCompiler` with an entry of its own) are split as the app's:
 * in a production build and after an edit or a new route in watch mode.
 */
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { describe, expect, test } from 'vitest'
import { createAppDirectory } from '@tanstack/compiler-test-utils/app-directory'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { build, rootRoute, routeApp, routeHead } from '../build-harness'
import { until } from '../generator-watch-session'

/** Builds `worker` in a child compiler (`worker.js`, chunks `worker-*.js`), its files watched by the app. */
function workerPlugin(
  worker: string,
  childPlugins: (compiler: any) => Array<unknown> = () => [],
) {
  return {
    apply(compiler: any) {
      compiler.hooks.make.tapPromise('app:worker', (compilation: any) => {
        const child = compilation.createChildCompiler(
          'app-worker',
          {
            filename: 'worker.js',
            chunkFilename: 'worker-[id].js',
          },
          [
            new compiler.webpack.EntryPlugin(compiler.context, worker, {
              name: 'worker',
            }),
            new compiler.webpack.webworker.WebWorkerTemplatePlugin(),
            ...childPlugins(compiler),
          ],
        )
        return new Promise<void>((resolve, reject) => {
          child.runAsChild(
            (error: Error | null, _entries: unknown, childCompilation: any) => {
              if (error) {
                reject(error)
                return
              }
              for (const kind of [
                'fileDependencies',
                'contextDependencies',
                'missingDependencies',
              ]) {
                for (const file of childCompilation[kind]) {
                  compilation[kind].add(file)
                }
              }
              resolve()
            },
          )
        })
      })
    },
  }
}

/**
 * Builds `entry` in a separate compiler given the app's rules (the router
 * plugin's loader rule among them) but not its plugins; its warnings are
 * the app's.
 */
function separateCompilerPlugin(entry: string) {
  return {
    apply(compiler: any) {
      compiler.hooks.make.tapPromise('app:separate', (compilation: any) => {
        const separate = compiler.webpack({
          context: compiler.context,
          mode: 'development',
          devtool: false,
          target: 'webworker',
          entry,
          output: {
            path: path.join(compiler.options.output.path, 'separate'),
          },
          resolve: { extensions: compiler.options.resolve.extensions },
          module: { rules: compiler.options.module.rules },
          infrastructureLogging: { level: 'none' },
          stats: 'none',
        })
        return new Promise<void>((resolve, reject) => {
          separate.run((error: Error | null, stats: any) => {
            if (error) {
              reject(error)
              return
            }
            compilation.warnings.push(...stats.compilation.warnings)
            separate.close(() => resolve())
          })
        })
      })
    },
  }
}

/** The worker's assets holding `marker`: `entry` or `chunk`. */
async function workerAssetsWith(outDir: string, marker: string) {
  const holding: Array<string> = []
  for (const file of await readdir(outDir).catch(() => [])) {
    if (
      file.startsWith('worker') &&
      (await readFile(path.join(outDir, file), 'utf8')).includes(marker)
    ) {
      holding.push(file === 'worker.js' ? 'entry' : 'chunk')
    }
  }
  return holding
}

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test('a production build splits the route component the child compiler reaches', async () => {
    const result = await build({
      bundler,
      files: routeApp(
        `${routeHead()}export const Route = createFileRoute('/')({ component: () => <p>MARK_INDEX</p> })\n`,
        {
          files: {
            'worker.ts': `import { routeTree } from './routeTree.gen'
self.onmessage = () => self.postMessage(Object.keys(routeTree.children ?? {}))
`,
          },
        },
      ),
      configure: (options) => {
        ;(options.plugins as Array<unknown>).push(workerPlugin('./worker.ts'))
      },
    })
    expect(await workerAssetsWith(result.outDir, 'MARK_INDEX')).toEqual([
      'chunk',
    ])
  })

  test('a separate compiler given the loader rule without the plugin warns once that it compiles nothing', async () => {
    const result = await build({
      bundler,
      files: routeApp(
        `${routeHead()}export const Route = createFileRoute('/')({ component: () => <p>MARK_INDEX</p> })\n`,
        {
          files: {
            'worker.ts': `import { routeTree } from './routeTree.gen'
self.onmessage = () => self.postMessage(Object.keys(routeTree.children ?? {}))
`,
          },
        },
      ),
      configure: (options) => {
        ;(options.plugins as Array<unknown>).push(
          separateCompilerPlugin('./worker.ts'),
        )
      },
    })
    // (Rspack's copied warning no longer names its module)
    expectDiagnostic(result.warnings, { severity: 'warning', times: 1 })
  })

  test('in watch mode an edited route and a new route are split in the child compiler', async () => {
    const root = await closeAtEnd(
      () => createAppDirectory(__dirname, '.child-compiler-'),
      (dir) => rm(dir, { recursive: true, force: true }),
    )
    const file = (relative: string) => path.join(root, relative)
    // Route files without JSX: the bundler compiles them without a loader
    const page = (id: string, marker: string) =>
      `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${id}')({ component: () => '${marker}' })
`
    await mkdir(file('routes'), { recursive: true })
    // (the generated tree imports route files without extensions)
    await writeFile(file('package.json'), '{}\n')
    await writeFile(file('app.js'), 'export const app = true\n')
    await writeFile(
      file('worker.js'),
      `import { routeTree } from './routeTree.gen.js'
self.onmessage = () => self.postMessage(Object.keys(routeTree.children ?? {}))
`,
    )
    await writeFile(file('routes/__root.js'), rootRoute)
    await writeFile(file('routes/page.js'), page('/page', 'MARK_PAGE'))

    const tanstackRouter =
      bundler === 'webpack'
        ? (await import('../../src/webpack')).tanstackRouter
        : (await import('../../src/rspack')).tanstackRouter
    const options = {
      context: root,
      mode: 'development',
      devtool: false,
      target: 'web',
      entry: './app.js',
      output: { path: file('dist'), filename: 'app.js' },
      infrastructureLogging: { level: 'none' },
      stats: 'none',
      plugins: [
        tanstackRouter({
          target: 'react',
          routesDirectory: file('routes'),
          generatedRouteTree: file('routeTree.gen.js'),
          disableTypes: true,
          disableLogging: true,
          autoCodeSplitting: true,
          codeSplittingOptions: { addHmr: false },
        }),
        // (nothing runs the bundle; a child compiler takes no `externals`)
        workerPlugin('./worker.js', (c) => [
          new c.webpack.ExternalsPlugin('commonjs', [/^@tanstack\//]),
        ]),
      ],
    }
    const compiler: any =
      bundler === 'webpack'
        ? (await import('webpack')).default(options as any)
        : (await import('@rsbuild/core')).rspack(options as any)
    const errors: Array<string> = []
    await closeAtEnd(
      () =>
        Promise.resolve(
          compiler.watch(
            { aggregateTimeout: 50 },
            (error: Error | null, stats: any) => {
              if (error) {
                errors.push(String(error))
              } else if (stats.hasErrors()) {
                const { errors: own, children } = stats.toJson({
                  all: false,
                  errors: true,
                  children: true,
                })
                for (const entry of [
                  ...own,
                  ...children.flatMap((child: any) => child.errors),
                ]) {
                  errors.push(entry.message)
                }
              }
            },
          ),
        ),
      (opened: any) => new Promise((resolve) => opened.close(resolve)),
    )

    const placementOf = async (marker: string) => {
      await until(
        async () => (await workerAssetsWith(file('dist'), marker)).length > 0,
        () => `no worker asset with ${marker} (${errors.join('\n')})`,
      )
      return workerAssetsWith(file('dist'), marker)
    }

    expect(await placementOf('MARK_PAGE')).toEqual(['chunk'])
    await writeFile(file('routes/page.js'), page('/page', 'MARK_EDITED'))
    expect(await placementOf('MARK_EDITED')).toEqual(['chunk'])
    await writeFile(file('routes/new.js'), page('/new', 'MARK_NEW'))
    expect(await placementOf('MARK_NEW')).toEqual(['chunk'])
    expect(errors).toEqual([])
  })
})
