/**
 * Import-protection cases main gets wrong in Vite dev with `behavior: 'error'`,
 * in Rsbuild dev, and as app-level twins of the mock pins (`.fails`: KNOWN-BUGS.md).
 */
import { createRequire } from 'node:module'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { buildStartShared, startBundlers } from '../../build-harness'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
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
import {
  runRsbuildClient,
  runViteClient,
  startBrowserRsbuildDevServer,
  startBrowserStartDevServerShared,
} from './client-pages'
import { secretServerModule, slug } from './hosts'
import type { RsbuildConfig } from '@rsbuild/core'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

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

/**
 * Each twin is a real app reading its denied import through `entry.read()`, on a
 * Vite dev server and in mock-mode builds; each value must be a safe mock unless
 * `expected` says otherwise, and no secret may reach the client.
 */
describe('app-level twins of the mock pins', () => {
  /** A dependency `name` exporting `query` and `epsilon`, denied by `client.specifiers`. */
  const deniedDependency = (name: string) => ({
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: { '.': './index.js' },
    }),
    [`node_modules/${name}/index.js`]: `export const query = () => 'MARK_SECRET'
export const epsilon = () => ({ deep: () => 'MARK_SECRET' })
`,
  })

  const mock = 'a safe mock'

  /** A custom JSX runtime whose `jsx` renders `MARK_CUSTOM_JSX`. */
  const customJsx = {
    'node_modules/custom-jsx/package.json': JSON.stringify({
      name: 'custom-jsx',
      type: 'module',
      exports: {
        './jsx-runtime': './jsx-runtime.js',
        './jsx-dev-runtime': './jsx-runtime.js',
      },
    }),
    'node_modules/custom-jsx/jsx-runtime.js': `export const Fragment = Symbol('Fragment')
export const jsx = () => 'MARK_CUSTOM_JSX'
export const jsxs = jsx
export const jsxDEV = jsx
`,
  }

  interface TwinCase {
    files: Record<string, string>
    importProtection?: ImportProtectionOptions
    /** What `entry.read()` gives, described (default: one safe mock). */
    expected?: Array<string>
    /** Builds only (a module the Vite dev server serves the browser as it is). */
    buildsOnly?: boolean
  }

  const twins: Record<string, TwinCase> = {
    'a module re-exporting a denied file as a namespace': {
      files: {
        'src/secret.server.ts': secretServerModule,
        'src/barrel.ts': `export * as secrets from './secret.server'\n`,
        'src/entry.ts': `import { secrets } from './barrel'
export const read = () => [secrets.secret()]
`,
      },
    },
    'a denied file re-exporting a namespace': {
      files: {
        'src/helpers.ts': `export const format = () => 'MARK_SECRET'\n`,
        'src/lib.server.ts': `export * as helpers from './helpers'\n`,
        'src/entry.ts': `import { helpers } from './lib.server'
export const read = () => [helpers.format()]
`,
      },
    },
    'a denied file exporting `delete`, used as `api.delete()`': {
      files: {
        'src/api.server.ts': `const remove = () => 'MARK_SECRET'
export { remove as delete }
`,
        'src/entry.ts': `import * as api from './api.server'
export const read = () => [api.delete()]
`,
      },
    },
    'a denied file exporting `eval` and `arguments`': {
      files: {
        'src/api.server.ts': `const a = () => 'MARK_SECRET'
const b = () => 'MARK_SECRET'
export { a as eval, b as arguments }
`,
        'src/entry.ts': `import * as api from './api.server'
export const read = () => [api.eval(), api.arguments()]
`,
      },
      expected: [mock, mock],
    },
    'a JSX pragma leading a denied import': {
      files: {
        ...customJsx,
        'src/secret.server.ts': secretServerModule,
        'src/page.tsx': `/** @jsxImportSource custom-jsx */
import { secret } from './secret.server'
export const Page = () => <div>{String(secret())}</div>
`,
        'src/entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
      },
      expected: ['MARK_CUSTOM_JSX'],
    },
    'a JSX pragma leading the import of a denied specifier': {
      files: {
        ...customJsx,
        ...deniedDependency('db-lib'),
        'src/page.tsx': `/** @jsxImportSource custom-jsx */
import { query } from 'db-lib'
export const Page = () => <div>{String(query())}</div>
`,
        'src/entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
      },
      importProtection: { client: { specifiers: ['db-lib'] } },
      expected: ['MARK_CUSTOM_JSX'],
    },
    'a JSX pragma after a directive, leading the import of a denied specifier':
      {
        files: {
          ...customJsx,
          ...deniedDependency('db-lib'),
          'src/page.tsx': `'use client'
/** @jsxImportSource custom-jsx */
import { query } from 'db-lib'
export const Page = () => <div>{String(query())}</div>
`,
          'src/entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
        },
        importProtection: { client: { specifiers: ['db-lib'] } },
        expected: ['MARK_CUSTOM_JSX'],
      },
    'a namespace member read in a function declared before the import': {
      files: {
        ...deniedDependency('db-lib'),
        'src/entry.ts': `export function read() {
  return [db.query()]
}
import * as db from 'db-lib'
`,
      },
      importProtection: { client: { specifiers: ['db-lib'] } },
    },
    'a namespace member read with a computed key, of a denied file': {
      files: {
        'src/model.server.ts': `export const epsilon = () => ({ deep: () => 'MARK_SECRET' })\n`,
        'src/entry.ts': `import * as ns from './model.server'
const key = 'epsilon'
export const read = () => [ns[key](), ns[key]().deep()]
`,
      },
      expected: [mock, mock],
    },
    'a namespace member read with a computed key, of a denied specifier': {
      files: {
        ...deniedDependency('db-lib'),
        'src/entry.ts': `import * as ns from 'db-lib'
const key = 'epsilon'
export const read = () => [ns[key](), ns[key]().deep()]
`,
      },
      importProtection: { client: { specifiers: ['db-lib'] } },
      expected: [mock, mock],
    },
    'a denied file exporting an enum and a namespace': {
      files: {
        'src/model.server.ts': `export enum Color {
  Red = 'MARK_SECRET',
}
export namespace Util {
  export const x = 'MARK_SECRET'
}
`,
        'src/entry.ts': `import { Color, Util } from './model.server'
export const read = () => [Color.Red, Util.x]
`,
      },
      expected: [mock, mock],
    },
    // A denied CommonJS module's mock owns the names `require()` results are read by.
    'denied CommonJS files read through require()': {
      files: {
        'src/a.server.cjs': `exports.secret = () => 'MARK_SECRET'
exports.token = () => 'MARK_SECRET'
`,
        'src/b.server.cjs': `exports.one = () => 'MARK_SECRET'
exports.two = () => 'MARK_SECRET'
`,
        'src/d.server.cjs': `exports.only = () => 'MARK_SECRET'\n`,
        'src/entry.ts': `const { secret, token: t } = require('./a.server.cjs')
const b = require('./b.server.cjs')
const d = require('./d.server.cjs').only
export const read = () => [secret, t, b.one, b['two'], d]
`,
      },
      expected: [mock, mock, mock, mock, mock],
      buildsOnly: true,
    },
  }

  /**
   * Every twin in one app per channel, in `src/<slug>/` with its own secret
   * (`MARK_SECRET_T<i>_`; `db-lib`'s is `MARK_SECRET_DBLIB`).
   */
  const names = Object.keys(twins)
  const twinFiles = (i: number): Record<string, string> =>
    Object.fromEntries(
      Object.entries(twins[names[i]!]!.files).map(([file, text]) =>
        file.startsWith('src/')
          ? [
              file.replace(/^src\//, `src/${slug(names[i]!)}/`),
              text.replaceAll('MARK_SECRET', `MARK_SECRET_T${i}_`),
            ]
          : [file, text.replaceAll('MARK_SECRET', 'MARK_SECRET_DBLIB')],
      ),
    )
  const appOf = (on: Array<string>): Record<string, string> => ({
    ...Object.assign({}, ...on.map((name) => twinFiles(names.indexOf(name)))),
    'src/entry.ts': `${on.map((name, i) => `import * as t${i} from './${slug(name)}/entry'`).join('\n')}
export const reads: Record<string, () => Array<unknown>> = {
${on.map((name, i) => `  ${JSON.stringify(name)}: t${i}.read,`).join('\n')}
}
`,
  })
  const twinOptions: ImportProtectionOptions = {
    client: {
      specifiers: [
        ...new Set(
          Object.values(twins).flatMap(
            ({ importProtection }) =>
              importProtection?.client?.specifiers ?? [],
          ),
        ),
      ],
    },
  }
  const scriptOf = (name: string) => `${describeValuePrelude}
try {
  return entry.reads[${JSON.stringify(name)}]().map((value) => describeValue(value, 'MARK_SECRET'))
} catch (error) {
  return ['throws: ' + String(error)]
}`
  const secretsOf = (i: number) => [
    ...new Set(
      Object.values(twinFiles(i)).flatMap(
        (text) => text.match(/MARK_SECRET\w*/g) ?? [],
      ),
    ),
  ]

  type Channel = 'vite dev' | `${(typeof startBundlers)[number]} build`
  const hosts = new Map<
    Channel,
    Promise<{
      run: (name: string) => Promise<unknown>
      hasRealCode: (i: number) => boolean
      close: () => Promise<void>
    }>
  >()
  afterAll(async () => {
    for (const host of hosts.values()) {
      await (await host.catch(() => undefined))?.close()
    }
  })
  function hostOf(channel: Channel) {
    let host = hosts.get(channel)
    if (!host) {
      host = (async () => {
        if (channel === 'vite dev') {
          const server = await startBrowserStartDevServerShared({
            files: appOf(names.filter((name) => !twins[name]!.buildsOnly)),
            start: {
              importProtection: twinOptions,
              router: { entry: 'entry.ts' },
            },
          })
          return {
            close: server.close,
            run: async (name: string) => {
              // The mock reports each use in the browser console.
              const silenced = vi
                .spyOn(console, 'error')
                .mockImplementation(() => {})
              try {
                return (
                  await runViteClient(server, '/src/entry.ts', scriptOf(name))
                ).result
              } finally {
                silenced.mockRestore()
              }
            },
            hasRealCode: () => false,
          }
        }
        const build = await buildStartShared({
          bundler: channel === 'vite build' ? 'vite' : 'rsbuild',
          files: appOf(names),
          entry: 'src/entry.ts',
          start: {
            importProtection: {
              ...twinOptions,
              behavior: 'mock',
              mockAccess: 'off',
            },
          },
        })
        const { client } = build
        const shipped = new Set(
          names.flatMap((_, i) =>
            secretsOf(i).filter((secret) => client.where(secret) !== 'nowhere'),
          ),
        )
        return {
          close: build.close,
          run: async (name: string) =>
            (await client.run(scriptOf(name))).result,
          hasRealCode: (i: number) =>
            secretsOf(i).some((secret) => shipped.has(secret)),
        }
      })()
      hosts.set(channel, host)
    }
    return host
  }

  for (const [i, name] of names.entries()) {
    const { expected = [mock], buildsOnly } = twins[name]!
    if (!buildsOnly) {
      test(`vite dev: ${name}`, async () => {
        expect(await (await hostOf('vite dev')).run(name)).toEqual(expected)
      })
    }
    for (const bundler of startBundlers) {
      test(`${bundler} build, mock mode: ${name}`, async () => {
        const { run, hasRealCode } = await hostOf(`${bundler} build`)
        expect({ read: await run(name), hasRealCode: hasRealCode(i) }).toEqual({
          read: expected,
          hasRealCode: false,
        })
      })
    }
  }
})
