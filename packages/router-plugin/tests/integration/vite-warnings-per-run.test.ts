/**
 * Vite builds print a route's warning once per file per run (J2.19): a
 * `vite build --watch` session is one run, its rebuilds included, and each
 * build of one plugin object is a run of its own, whichever environment the
 * plugin applies to.
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { openDiagnosticChannel } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { expect, test } from 'vitest'
import { createBuilder } from 'vite'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { tanstackRouter } from '../../src/vite'
import { head, rootRoute } from '../build-harness'
import type { InlineConfig } from 'vite'
import type { RouterPluginOptions } from '../build-harness'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

// (an exported component stays in the route module: the build warns)
const warnedRoute = `${head}export function Page() {
  return <p>MARK_PAGE</p>
}
export const Route = createFileRoute('/')({ component: Page })
`

async function warningApp() {
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: harnessDir,
        prefix: '.vite-warnings-per-run-',
        files: {
          'routes/__root.tsx': rootRoute,
          'routes/index.tsx': warnedRoute,
          'lib.ts': 'export const version = 1\n',
          'entry.ts': `export { routeTree } from './routeTree.gen'\nexport { version } from './lib'\n`,
        },
      }),
    (opened) => opened.dispose(),
  )
  const channel = await closeAtEnd(
    () => Promise.resolve(openDiagnosticChannel()),
    (opened) => opened.close(),
  )
  const options = (extra: RouterPluginOptions = {}): RouterPluginOptions => ({
    target: 'react',
    autoCodeSplitting: true,
    routesDirectory: path.join(app.root, 'routes'),
    generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
    ...extra,
  })
  const config = (
    plugins: InlineConfig['plugins'],
    extra: InlineConfig = {},
  ): InlineConfig => ({
    root: app.root,
    configFile: false,
    customLogger: channel.viteLogger(),
    plugins,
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
    ...extra,
    build: {
      ...extra.build,
      rollupOptions: { external: [/^@tanstack\//, /^react/] },
    },
  })
  const warned = (times: number) =>
    expectDiagnostic(channel.diagnostics, {
      severity: 'warning',
      file: 'routes/index.tsx',
      root: app.root,
      times,
    })
  return { root: app.root, options, config, warned }
}

/** What `builder.build` returns in watch mode. */
interface Watcher {
  on: (event: 'event', listener: (event: { code: string }) => void) => void
  close: () => Promise<void>
}

test('vite build --watch: a rebuild prints no warning the session printed', async () => {
  const app = await warningApp()
  const builder = await createBuilder(
    app.config([tanstackRouter(app.options())], { build: { watch: {} } }),
  )
  const watcher = await closeAtEnd(
    async () =>
      (await builder.build(builder.environments.client!)) as unknown as Watcher,
    (opened) => opened.close(),
  )
  let ends = 0
  watcher.on('event', (event) => {
    if (event.code === 'END') {
      ends++
    }
  })
  await expect.poll(() => ends, { timeout: 20_000 }).toBe(1)
  app.warned(1)
  for (const version of [2, 3]) {
    await writeFile(
      path.join(app.root, 'lib.ts'),
      `export const version = ${version}\n`,
    )
    await expect
      .poll(() => ends, { timeout: 20_000 })
      .toBe(version)
  }
  app.warned(1)
})

test('plugin.vite.environmentName: each build of one plugin object prints the warning', async () => {
  const app = await warningApp()
  const plugins = [
    tanstackRouter(app.options({ plugin: { vite: { environmentName: 'ssr' } } })),
  ]
  for (const times of [1, 2]) {
    const builder = await createBuilder(app.config(plugins))
    await builder.build(builder.environments.ssr!)
    app.warned(times)
  }
})
