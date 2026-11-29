/**
 * A server-only marker in a package's module denies it to every importer not
 * exempt or allowed, including a package barrel the compiler does not compile,
 * reported at its import (SPEC J6.10).
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { appManifest, installPackage } from '../../package-layouts'
import {
  rejection,
  reportedViolations,
  violationsOf,
} from '../../importProtection/start-apps'
import type { PackageLayout, StartDeclaration } from '../../package-layouts'
import type { StartBundler } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const auditLib = (declaration: StartDeclaration, sideEffects?: boolean) => ({
  name: 'audit-lib',
  declaration,
  ...(sideEffects !== undefined && { manifest: { sideEffects } }),
  files: {
    'index.js': `export { secret } from './secret.js'\nexport const SAFE = 'MARK_SAFE'\n`,
    'secret.js': `import '@tanstack/react-start/server-only'\nexport const secret = () => 'MARK_SECRET'\n`,
  },
})

function app(
  layout: PackageLayout,
  declaration: StartDeclaration,
  use: 'secret' | 'SAFE',
  sideEffects?: boolean,
) {
  const lib = installPackage(layout, auditLib(declaration, sideEffects))
  return {
    lib,
    options: {
      files: {
        ...lib.files,
        'src/entry.ts':
          use === 'secret'
            ? `import { secret } from '${lib.importAs}'\nexport const read = () => secret()\n`
            : `import { SAFE } from '${lib.importAs}'\nexport const read = () => SAFE\n`,
      },
      symlinks: lib.symlinks,
      packageJson: appManifest([lib]),
      entry: 'src/entry.ts',
    },
  }
}

const barrelCases: Array<[PackageLayout, StartDeclaration]> = [
  ['npm', 'peer'],
  ['pnpm', 'none'],
  ['workspace', 'none'],
  ['alias', 'peer'],
]

describe.each(startBundlers)('%s build', (bundler: StartBundler) => {
  // Main bug: Rsbuild ships the marked module (KNOWN-BUGS.md).
  test.each(barrelCases)(
    'a marked module behind a package barrel (%s layout, %s declaration) fails the build at the barrel',
    async (layout, declaration) => {
      const { lib, options } = app(layout, declaration, 'secret')
      const error = await rejection(buildStart({ bundler, ...options }))
      const reported = reportedViolations(error)
      expect(reported).not.toEqual([])
      for (const { environment, importer } of reported) {
        expect(environment).toBe('client')
        expect(importer).toMatch(
          new RegExp(
            `^${lib.directory.replace(/[.+]/g, '\\$&')}/index\\.js:1:`,
          ),
        )
      }
    },
  )

  test.each<[string, ImportProtectionOptions]>([
    ['ignoreImporters', { ignoreImporters: ['**/audit-lib/index.js'] }],
    ['exclude', { exclude: ['**/audit-lib/index.js'] }],
  ])(
    'the package barrel listed in %s gets the real module, nothing reported',
    async (_, importProtection) => {
      const { options } = app('npm', 'none', 'secret')
      const build = await buildStart({
        bundler,
        ...options,
        start: { importProtection },
      })
      expect(
        (await build.client.run(`return String(entry.read())`)).result,
      ).toBe('MARK_SECRET')
      expect(reportedViolations(build)).toEqual([])
      expect(problems(build.diagnostics).map(({ text }) => text)).toEqual([])
    },
  )

  test('allowImport is asked about the marked file with the file as importer and resolved; allowing it gives the real module', async () => {
    const { lib, options } = app('npm', 'none', 'secret')
    const asked: Array<{ importer: string; resolved?: string }> = []
    const build = await buildStart({
      bundler,
      ...options,
      start: {
        importProtection: {
          allowImport: (info) => {
            asked.push({ importer: info.importer, resolved: info.resolved })
            return info.resolved?.endsWith('/audit-lib/secret.js') === true
          },
        },
      },
    })
    expect((await build.client.run(`return String(entry.read())`)).result).toBe(
      'MARK_SECRET',
    )
    const secret = `${build.root}/${lib.directory}/secret.js`
    expect(asked).toEqual([{ importer: secret, resolved: secret }])
  })

  // `excludeFiles` skips the file-name rules only.
  test('a marked app file matched by excludeFiles is denied', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/vendor/secret.ts': `import '@tanstack/react-start/server-only'\nexport const secret = () => 'MARK_SECRET'\n`,
          'src/entry.ts': `import { secret } from './vendor/secret'\nexport const read = () => secret()\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: { client: { excludeFiles: ['src/vendor/**'] } },
        },
      }),
    )
    expect(
      reportedViolations(error).map(({ importer }) => importer),
    ).toContainEqual(expect.stringMatching(/^src\/entry\.ts:1:/))
  })

  // File-name rules apply to the app's own files only.
  test.each<PackageLayout>(['npm', 'workspace'])(
    'an unmarked .server.js imported inside a package (%s layout) builds',
    async (layout) => {
      const lib = installPackage(layout, {
        name: 'name-lib',
        declaration: 'peer',
        files: {
          'index.js': `export { value } from './db.server.js'\n`,
          'db.server.js': `export const value = () => 'MARK_DB'\n`,
        },
      })
      const build = await buildStart({
        bundler,
        files: {
          ...lib.files,
          'src/entry.ts': `import { value } from 'name-lib'\nexport const read = () => value()\n`,
        },
        symlinks: lib.symlinks,
        packageJson: appManifest([lib]),
        entry: 'src/entry.ts',
      })
      expect(
        (await build.client.run(`return String(entry.read())`)).result,
      ).toBe('MARK_DB')
      expect(reportedViolations(build)).toEqual([])
    },
  )
})

// Main bug: Rsbuild builds these (KNOWN-BUGS.md).
describe.each(startBundlers)(
  '%s build, the app free of side effects',
  (bundler) => {
    test.each(['secret', 'secret.server'])(
      'a bare import of a server-only-marked module (%s.ts) fails the build at the import',
      async (name) => {
        const error = await rejection(
          buildStart({
            bundler,
            files: {
              [`src/${name}.ts`]: `import '@tanstack/react-start/server-only'\n;(globalThis as any).secret = 'MARK_SECRET'\n`,
              'src/entry.ts': `import './${name}'\nexport const read = () => 'MARK_READ'\n`,
            },
            entry: 'src/entry.ts',
            sideEffects: false,
          }),
        )
        expect(
          reportedViolations(error).map(({ importer }) => importer),
        ).toContainEqual(expect.stringMatching(/^src\/entry\.ts:1:/))
      },
    )
  },
)

describe.each(startBundlers)('%s build, a package in the scope', (bundler) => {
  test('a specifier rule denies the import of a package under src/node_modules', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'node_modules/secret-sdk/package.json': JSON.stringify({
            name: 'secret-sdk',
            type: 'module',
            exports: { '.': './index.js' },
          }),
          'node_modules/secret-sdk/index.js': `export const sdk = () => 'MARK_SDK'\n`,
          'src/node_modules/vendored/package.json': JSON.stringify({
            name: 'vendored',
            type: 'module',
            exports: { '.': './index.js' },
          }),
          'src/node_modules/vendored/index.js': `import { sdk } from 'secret-sdk'\nexport const read = () => sdk()\n`,
          'src/entry.ts': `import { read } from 'vendored'\nexport { read }\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: { client: { specifiers: ['secret-sdk'] } },
        },
      }),
    )
    expect(
      reportedViolations(error).map(({ importer }) => importer),
    ).toContainEqual(
      expect.stringMatching(/^src\/node_modules\/vendored\/index\.js:1:/),
    )
  })
})

/** A monorepo app reading the marked module of `ui-kit` at `<hoist>node_modules` (`repo/`: above the app). */
const uiKitApp = (
  bundler: StartBundler,
  hoist: '' | 'repo/',
  importProtection: ImportProtectionOptions,
) => {
  const kit = {
    [`${hoist}node_modules/ui-kit/package.json`]: JSON.stringify({
      name: 'ui-kit',
      type: 'module',
      exports: { '.': './index.js' },
    }),
    [`${hoist}node_modules/ui-kit/index.js`]: `export { secret } from './secret.js'\n`,
    [`${hoist}node_modules/ui-kit/secret.js`]: `import '@tanstack/react-start/server-only'\nexport const secret = () => 'MARK_SECRET'\n`,
  }
  return buildStart({
    bundler,
    workspace: {
      app: 'repo/apps/web',
      files: {
        'repo/package.json': JSON.stringify({
          name: 'monorepo',
          private: true,
        }),
        ...(hoist ? kit : {}),
      },
    },
    packageJson: {
      name: 'web',
      private: true,
      type: 'module',
      dependencies: { 'ui-kit': '*' },
    },
    files: {
      ...(hoist ? {} : kit),
      'src/entry.ts': `import { secret } from 'ui-kit'\nexport const read = () => secret()\n`,
    },
    entry: 'src/entry.ts',
    start: { importProtection },
  })
}

// Main bug: Vite fails on the marker (KNOWN-BUGS.md).
describe.each(startBundlers)('%s build, a hoisted package', (bundler) => {
  test.each<[string, ImportProtectionOptions]>([
    ['ignoreImporters', { ignoreImporters: ['**/ui-kit/index.js'] }],
    ['exclude', { exclude: ['**/ui-kit/index.js'] }],
  ])(
    'the barrel listed in %s gets the real module, nothing reported',
    async (_, importProtection) => {
      const build = await uiKitApp(bundler, 'repo/', importProtection)
      expect(
        (await build.client.run(`return String(entry.read())`)).result,
      ).toBe('MARK_SECRET')
      expect(reportedViolations(build)).toEqual([])
      expect(problems(build.diagnostics).map(({ text }) => text)).toEqual([])
    },
  )
})

describe.each(startBundlers)(
  '%s build, a package importing a marked package',
  (bundler) => {
    test.each(['secret-lib', '@acme/secret-lib'])(
      'by %s: the report is at the import, with its specifier',
      async (name) => {
        const marked = {
          [`node_modules/${name}/package.json`]: JSON.stringify({
            name,
            type: 'module',
            exports: { '.': './entry.js' },
          }),
          [`node_modules/${name}/entry.js`]: `import '@tanstack/react-start/server-only'\nexport const secret = () => 'MARK_SECRET'\n`,
        }
        const error = await rejection(
          buildStart({
            bundler,
            files: {
              ...marked,
              'node_modules/wrapper-lib/package.json': JSON.stringify({
                name: 'wrapper-lib',
                type: 'module',
                exports: { '.': './index.js' },
              }),
              // A comment naming the package is no import.
              'node_modules/wrapper-lib/index.js': `// re-exports '${name}'\nexport const VERSION = '1'\nexport { secret } from '${name}'\n`,
              'src/entry.ts': `import { secret } from 'wrapper-lib'\nexport const read = () => secret()\n`,
            },
            entry: 'src/entry.ts',
          }),
        )
        const reported = violationsOf(error)
        expect(reported).not.toEqual([])
        for (const v of reported) {
          expect(v.importer).toMatch(/^node_modules\/wrapper-lib\/index\.js:3:/)
          expect(v.specifier).toBe(name)
        }
      },
    )
  },
)

// Exemption patterns Vite's id filter cannot express must still exempt.
describe.each(startBundlers)('%s build, exemption patterns', (bundler) => {
  const app = (ignoreImporters: Array<string>) =>
    uiKitApp(bundler, '', { ignoreImporters })

  test.each([
    '!**/apps/web/**',
    './!**/apps/web/**',
    '././node_modules/ui-kit/**',
  ])(
    "%s exempts the package's barrel: the real module, nothing reported",
    async (pattern) => {
      const build = await app([pattern])
      expect(
        (await build.client.run(`return String(entry.read())`)).result,
      ).toBe('MARK_SECRET')
      expect(reportedViolations(build)).toEqual([])
      expect(problems(build.diagnostics).map(({ text }) => text)).toEqual([])
    },
  )

  test('an empty pattern exempts nothing: the build fails at the barrel', async () => {
    const error = await rejection(app(['']))
    const reported = reportedViolations(error)
    expect(reported).not.toEqual([])
    for (const { importer } of reported) {
      expect(importer).toMatch(/^node_modules\/ui-kit\/index\.js:1:/)
    }
  })
})
