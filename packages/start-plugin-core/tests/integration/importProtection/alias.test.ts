/**
 * Import protection through a `tsconfig.json` `paths` alias (SPEC J6.1, J6.5, G11),
 * per resolver: a build fails naming `~/secret.server` at an original line, dev
 * gives a safe mock, and dev with `behavior: { dev: 'error' }` reports it.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tsconfigPaths from 'vite-tsconfig-paths'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { startRuntimeLinks } from '../../build-harness'
import { buildStart } from '../../build-start'
import { startPlugin, startPluginFiles } from '../../dev-server'
import { probeMockPrelude, safeMock } from '../../importProtection/mock-helpers'
import {
  locationIn,
  rejection,
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { originalLocation } from '../../importProtection/original-location'
import {
  clientFixturePlugin,
  runInClient,
  runViteClient,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { Recorded } from '../../importProtection/start-apps'
import type { PluginOption } from 'vite'

const compileTimeout = 60_000

const testsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
)

const widget = `import { secret } from '~/secret.server'
export const widget = () => secret()
`

/** The entry re-exports the widget and gives it to the page (`globalThis.widget`). */
const aliasApp = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      jsx: 'react-jsx',
      paths: { '~/*': ['./src/*'] },
    },
    include: ['src'],
  }),
  'src/secret.server.ts': `;(globalThis as any).secretLoaded = 'MARK_SECRET_LOADED'
export const secret = () => 'MARK_SECRET'
`,
  'src/components/widget.ts': widget,
  'src/entry.ts': `import { widget } from './components/widget'
;(globalThis as any).widget = widget
export { widget }
`,
}

/** Located, if at all (SPEC §5 item 14), at the import or the use (J6.5). */
const expectedReport = {
  environment: 'client',
  specifier: '~/secret.server',
  importer: originalLocation(
    locationIn('src/components/widget.ts', widget, 2, 'secret()'),
    1,
    { unavailable: true },
  ),
}

const reportsOf = (recorded: Recorded) =>
  violationsOf(recorded).map(({ environment, specifier, importer }) => ({
    environment,
    specifier,
    importer,
  }))

type ViteAlias =
  | 'vite-tsconfig-paths before Start'
  | 'vite-tsconfig-paths after Start'
  | 'resolve.tsconfigPaths'

const viteAliases: Array<{
  alias: ViteAlias
  files: Record<string, string>
  viteConfig: object
  devPlugins: (start: PluginOption) => Array<PluginOption>
  devConfig: object
}> = [
  {
    alias: 'vite-tsconfig-paths before Start',
    files: {
      'vite.config.ts': `import tsconfigPaths from 'vite-tsconfig-paths'
export default { plugins: [tsconfigPaths()] }
`,
    },
    // Vite loads the app's config file, whose plugins come before Start's.
    viteConfig: { configFile: 'vite.config.ts' },
    devPlugins: (start) => [tsconfigPaths(), start],
    devConfig: {},
  },
  {
    alias: 'vite-tsconfig-paths after Start',
    files: {},
    viteConfig: { plugins: [tsconfigPaths()] },
    devPlugins: (start) => [start, tsconfigPaths()],
    devConfig: {},
  },
  {
    alias: 'resolve.tsconfigPaths',
    files: {},
    viteConfig: { resolve: { tsconfigPaths: true } },
    devPlugins: (start) => [start],
    devConfig: { resolve: { tsconfigPaths: true } },
  },
]

function startAliasDevServer(
  alias: (typeof viteAliases)[number],
  importProtection: ImportProtectionOptions,
) {
  return closeAtEnd(async () => {
    const recorder = violationRecorder(importProtection)
    const server = await createDevServer({
      dir: testsDir,
      prefix: '.start-dev-server-',
      files: { ...startPluginFiles, ...aliasApp },
      browser: true,
      symlinks: startRuntimeLinks(),
      config: alias.devConfig,
      plugins: ({ root }) => [
        clientFixturePlugin,
        ...alias.devPlugins(
          startPlugin(root, { importProtection: recorder.importProtection }),
        ),
      ],
    })
    return Object.assign(server, { violations: recorder.violations })
  })
}

function expectAliasFailure(recorded: Recorded) {
  const reports = reportsOf(recorded)
  expect(reports).not.toEqual([])
  for (const report of reports) {
    expect(report).toEqual(expectedReport)
  }
}

describe.each(viteAliases)('vite: $alias', (alias) => {
  test('the build fails, reporting the aliased specifier at its original line', async () => {
    const error = await rejection(
      buildStart({
        files: { ...aliasApp, ...alias.files },
        entry: 'src/entry.ts',
        viteConfig: alias.viteConfig,
      }),
    )
    expectAliasFailure(error)
  })

  test('dev: the importer gets a safe mock, and the denied file never runs', async () => {
    const server = await startAliasDevServer(alias, {})
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      `${probeMockPrelude}
return { probe: probeMock(entry.widget(), 'MARK_SECRET'), loaded: globalThis.secretLoaded ?? null }`,
    )
    expect(result).toEqual({ probe: safeMock, loaded: null })
  })

  test('dev with behavior error: the load fails, reporting the aliased specifier at its original line', async () => {
    const server = await startAliasDevServer(alias, {
      behavior: { dev: 'error' },
    })
    await rejection(server.load('/src/entry.ts'))
    expectAliasFailure(server)
  })
})

describe('rsbuild: tsconfig paths', () => {
  test('the build fails, reporting the aliased specifier at its original line', async () => {
    const error = await rejection(
      buildStart({
        bundler: 'rsbuild',
        files: aliasApp,
        entry: 'src/entry.ts',
      }),
    )
    expect(reportsOf(error)).toEqual([expectedReport])
  })

  test('dev: the importer gets a safe mock, and the denied file never runs', async () => {
    const recorder = violationRecorder()
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      files: aliasApp,
      start: { importProtection: recorder.importProtection },
    })
    expectNoDiagnostic(server.diagnostics, { severity: 'error' })
    const { result } = await captureDiagnostics(() =>
      runInClient(
        server,
        `${probeMockPrelude}
return {
  probe: probeMock(globalThis.widget(), 'MARK_SECRET'),
  loaded: globalThis.secretLoaded ?? null,
}`,
      ),
    )
    expect(result).toEqual({ result: { probe: safeMock, loaded: null } })
    expect(reportsOf({ root: server.root, ...recorder })).toEqual([
      expectedReport,
    ])
  })

  test('dev with behavior error: the compile fails, reporting the aliased specifier at its original line', async () => {
    const recorder = violationRecorder({ behavior: { dev: 'error' } })
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      files: aliasApp,
      start: { importProtection: recorder.importProtection },
    })
    expect(reportsOf({ root: server.root, ...recorder })).toEqual([
      expectedReport,
    ])
  })
})
