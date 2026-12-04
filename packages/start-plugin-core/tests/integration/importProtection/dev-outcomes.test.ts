/**
 * Import-protection cases main gets wrong in Vite dev with `behavior: 'error'`
 * and in Rsbuild dev (`.fails`: KNOWN-BUGS.md).
 */
import { createRequire } from 'node:module'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import {
  distinct,
  factoryTopLevelCall,
  rejection,
  reportedImporters,
  reportedViolations,
  serverFnFactoryApp,
  startProtectedDevServer,
  violationRecorder,
} from '../../importProtection/start-apps'
import { originalLocation } from '../../importProtection/original-location'
import { runRsbuildClient, startBrowserRsbuildDevServer } from './client-pages'
import { secretServerModule } from './hosts'
import type { RsbuildConfig } from '@rsbuild/core'

const require = createRequire(import.meta.url)

describe('Vite dev, behavior "error"', () => {
  /** `serverFnFactoryApp` with a top-level `getRequest()` call in `module`, without the leak. */
  const topLevelCallApp = (module: 'src/factory.ts' | 'src/other.ts') => {
    const app: Record<string, string> = {
      ...serverFnFactoryApp(
        module === 'src/factory.ts' ? factoryTopLevelCall : '',
      ),
      'src/entry.ts': `export { fn } from './usage'\nexport * from './other'\n`,
      'src/other.ts':
        module === 'src/other.ts'
          ? `import { getRequest } from '@tanstack/react-start/server'\n${factoryTopLevelCall}`
          : `export const other = 1\n`,
    }
    delete app['src/leak.ts']
    return app
  }

  /** The importers loading the app reports, or `'loaded'`. */
  async function loadOutcome(files: Record<string, string>) {
    const server = await startProtectedDevServer(files, { behavior: 'error' })
    const failed = await rejection(
      server.load('/src/entry.ts', { skip: /^\/@(vite|fs)\// }),
    ).then(
      () => true,
      () => false,
    )
    return failed ? distinct(reportedImporters(server)) : 'loaded'
  }

  test('a module calling a denied import at the top level fails to load', async () => {
    expect(await loadOutcome(topLevelCallApp('src/other.ts'))).toEqual([
      'client src/other.ts',
    ])
  })

  // Main bug: a factory module's denied top-level call loads (KNOWN-BUGS.md).
  test('a server fn factory module calling a denied import at the top level fails to load', async () => {
    expect(await loadOutcome(topLevelCallApp('src/factory.ts'))).toEqual([
      'client src/factory.ts',
    ])
  })

  test('a module a server fn factory module imports, calling a denied import at the top level, fails to load', async () => {
    const app = topLevelCallApp('src/other.ts')
    app['src/factory.ts'] += `export { request } from './other'\n`
    app['src/entry.ts'] = `export { fn } from './usage'\n`
    expect(await loadOutcome(app)).toEqual(['client src/other.ts'])
  })
})

describe('Rsbuild dev', () => {
  const compileTimeout = 60_000

  /** An Rspack rule takes `.page` files as JavaScript. */
  const pageModules: RsbuildConfig = {
    tools: {
      rspack: {
        module: { rules: [{ test: /\.page$/, type: 'javascript/auto' }] },
      },
    },
  }

  test('a module of a custom type without a denied import runs in the client', async () => {
    const server = await startBrowserRsbuildDevServer({
      compileTimeout,
      importProtection: {
        behavior: 'error',
        client: { specifiers: ['db-lib'] },
      },
      config: pageModules,
      files: {
        'src/home.page': `export const page = () => 'MARK_PAGE'\n`,
        'src/entry.ts': `import { page } from './home.page'\nconsole.log(page())\n`,
      },
    })
    expectNoDiagnostic(server.diagnostics, { severity: 'error' })
    expect(
      (await runRsbuildClient(server)).filter((text) => text.includes('MARK_')),
    ).toEqual(['MARK_PAGE'])
  })

  /** What a page `home<ext>` importing `files`' denied module reports, and whether its real code ran. */
  async function pageOutcome(
    files: Record<string, string>,
    config = pageModules,
    ext = '.page',
  ) {
    const recorder = violationRecorder({
      behavior: 'error',
      client: { specifiers: ['db-lib'] },
    })
    const server = await startBrowserRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      config,
      files: {
        ...files,
        'src/entry.ts': `import { page } from './home${ext}'\nconsole.log(page())\n`,
      },
    })
    // A denied module fails to build: the page throws the denial.
    const messages = await runRsbuildClient(server).catch((error: unknown) =>
      String(error).includes('[import-protection] Import denied')
        ? []
        : Promise.reject(error as Error),
    )
    return {
      recorded: { root: server.root, violations: recorder.violations },
      ranRealCode: messages.some((message) => message.includes('MARK_')),
    }
  }
  const customTypeOutcome = async (files: Record<string, string>) => {
    const { recorded, ranRealCode } = await pageOutcome(files)
    return { reported: reportedImporters(recorded), ranRealCode }
  }

  // The denied file is compiled and reported as its own importer.
  test('a module of a custom type importing a denied file is reported, and its real code does not run', async () => {
    expect(
      await customTypeOutcome({
        'src/secret.server.ts': secretServerModule,
        'src/home.page': `import { secret } from './secret.server'\nexport const page = () => secret()\n`,
      }),
    ).toEqual({
      reported: ['client src/secret.server.ts'],
      ranRealCode: false,
    })
  })

  // Bug: only JS/TS importers are checked, so a custom type's denied specifier is neither reported nor mocked.
  test.fails(
    'a module of a custom type importing a denied specifier is reported, and its real code does not run',
    async () => {
      expect(
        await customTypeOutcome({
          'node_modules/db-lib/package.json': JSON.stringify({
            name: 'db-lib',
            type: 'module',
            exports: { '.': './index.js' },
          }),
          'node_modules/db-lib/index.js': `export const secret = () => 'MARK_LIB'\n`,
          'src/home.page': `import { secret } from 'db-lib'\nexport const page = () => secret()\n`,
        }),
      ).toEqual({ reported: ['client src/home.page'], ranRealCode: false })
    },
  )

  const mdxModules: RsbuildConfig = {
    output: { sourceMap: { js: 'source-map' } },
    tools: {
      rspack: {
        module: {
          rules: [
            {
              test: /\.mdx$/,
              use: [{ loader: require.resolve('@mdx-js/loader') }],
            },
          ],
        },
      },
    },
  }

  // A report names the .mdx source at the import (line 3) or the use (SPEC J6.5).
  test.each<{ name: string; files: Record<string, string> }>([
    {
      name: 'a denied file',
      files: {
        'src/secret.server.ts': secretServerModule,
        'src/home.mdx': `# Home

import { secret } from './secret.server'
export const page = () => secret()
`,
      },
    },
    {
      name: 'a denied specifier',
      files: {
        'node_modules/db-lib/package.json': JSON.stringify({
          name: 'db-lib',
          type: 'module',
          exports: { '.': './index.js' },
        }),
        'node_modules/db-lib/index.js': `export const secret = () => 'MARK_LIB'\n`,
        'src/home.mdx': `# Home

import { secret } from 'db-lib'
export const page = () => secret()
`,
      },
    },
  ])(
    'an .mdx page importing $name is reported in its source, and its real code does not run',
    async ({ files }) => {
      const { recorded, ranRealCode } = await pageOutcome(
        files,
        mdxModules,
        '.mdx',
      )
      expect({
        reported: reportedViolations(recorded).map(
          ({ environment, importer }) => `${environment} ${importer}`,
        ),
        ranRealCode,
      }).toEqual({
        reported: [originalLocation('client src/home.mdx:4:27', 3)],
        ranRealCode: false,
      })
    },
  )

  test('an onViolation that throws ends the compile with its error', async () => {
    const outcome = await startBrowserRsbuildDevServer({
      importProtection: {
        onViolation: () => {
          throw new Error('MARK_THROWN')
        },
      },
      compileTimeout,
      files: {
        'src/secret.server.ts': `export const secret = () => 'secret'\n`,
        'src/entry.ts': `import { secret } from './secret.server'\nconsole.log(secret())\n`,
      },
    }).then(
      (server) =>
        findDiagnostics(server.diagnostics, { severity: 'error' })
          .map(({ text }) => text)
          .join('\n'),
      (error: Error) => error.message,
    )
    expect(outcome).toContain('MARK_THROWN')
  })
})
