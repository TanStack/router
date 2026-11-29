/**
 * Import protection's default rules (SPEC J6.1, J6.10) and configured glob and
 * RegExp matching (J6.11) on a Vite dev server, in each environment. The Solid
 * and Vue packages are stand-ins the rules name by specifier.
 */
import { describe, expect, test } from 'vitest'
import {
  reportedImporters,
  startProtectedDevServer,
} from '../../importProtection/start-apps'

/** A stand-in package `name` whose subpath modules each export `value`. */
function standInPackage(name: string, subpaths: Array<string>) {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: Object.fromEntries(
        subpaths.map((subpath) => [`./${subpath}`, `./${subpath}.js`]),
      ),
    }),
    ...Object.fromEntries(
      subpaths.map((subpath) => [
        `node_modules/${name}/${subpath}.js`,
        `export const value = () => 'REAL_${name}/${subpath}'\n`,
      ]),
    ),
  }
}

/** A package `name` whose entry is `index.js`, with other files. */
function plainPackage(name: string, files: Record<string, string>) {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: './index.js',
    }),
    ...Object.fromEntries(
      Object.entries(files).map(([file, code]) => [
        `node_modules/${name}/${file}`,
        code,
      ]),
    ),
  }
}

/** A dependency whose entries resolve to `db.server.js` and `widget.client.js` (like `react-tweet`). */
const dependencyFiles = {
  'node_modules/dep-pkg/package.json': JSON.stringify({
    name: 'dep-pkg',
    type: 'module',
    exports: { './secret': './db.server.js', './widget': './widget.client.js' },
  }),
  'node_modules/dep-pkg/db.server.js': `export const secret = () => 'REAL_DEP_SERVER'\n`,
  'node_modules/dep-pkg/widget.client.js': `export const widget = () => 'REAL_DEP_CLIENT'\n`,
}
const dependencyUse = {
  'src/uses/dep.ts': `import { secret } from 'dep-pkg/secret'
import { widget } from 'dep-pkg/widget'
export const useDep = () => [secret(), widget()]
`,
}

/** The reports of `environment` are exactly `expected`, each at one of its files (SPEC J6.5). */
function expectReported(
  located: Array<string>,
  environment: 'client' | 'server',
  expected: Record<string, Array<string>>,
) {
  const files = [
    ...new Set(
      located
        .filter((entry) => entry.startsWith(`${environment} `))
        .map((entry) => entry.slice(environment.length + 1)),
    ),
  ]
  const unexpected = files.filter(
    (file) => !Object.values(expected).some((places) => places.includes(file)),
  )
  const missing = Object.entries(expected)
    .filter(([, places]) => !places.some((place) => files.includes(place)))
    .map(([name]) => name)
  expect({ unexpected, missing }).toEqual({ unexpected: [], missing: [] })
}

describe('the default rules', () => {
  const files = {
    ...standInPackage('@tanstack/solid-start', [
      'server',
      'server-only',
      'client-only',
    ]),
    ...standInPackage('@tanstack/vue-start', [
      'server',
      'server-only',
      'client-only',
    ]),
    ...dependencyFiles,
    'src/uses/react-server.ts': `import { getRequest } from '@tanstack/react-start/server'
export const reactServer = () => getRequest()
`,
    'src/uses/solid-server.ts': `import { value } from '@tanstack/solid-start/server'
export const solidServer = () => value()
`,
    'src/uses/vue-server.ts': `import { value } from '@tanstack/vue-start/server'
export const vueServer = () => value()
`,
    'src/solid-marked.ts': `import '@tanstack/solid-start/server-only'
export const solidMarked = () => 'MARK_SOLID_SERVER_ONLY'
`,
    'src/vue-marked.ts': `import '@tanstack/vue-start/server-only'
export const vueMarked = () => 'MARK_VUE_SERVER_ONLY'
`,
    'src/uses/solid-marked.ts': `import { solidMarked } from '../solid-marked'
export const useSolidMarked = () => solidMarked()
`,
    'src/uses/vue-marked.ts': `import { vueMarked } from '../vue-marked'
export const useVueMarked = () => vueMarked()
`,
    'src/solid-client-marked.ts': `import '@tanstack/solid-start/client-only'
export const solidClient = () => 'MARK_SOLID_CLIENT_ONLY'
`,
    'src/vue-client-marked.ts': `import '@tanstack/vue-start/client-only'
export const vueClient = () => 'MARK_VUE_CLIENT_ONLY'
`,
    'src/uses/solid-client-marked.ts': `import { solidClient } from '../solid-client-marked'
export const useSolidClient = () => solidClient()
`,
    'src/uses/vue-client-marked.ts': `import { vueClient } from '../vue-client-marked'
export const useVueClient = () => vueClient()
`,
    ...dependencyUse,
    'src/entry.ts': `export * from './uses/react-server'
export * from './uses/solid-server'
export * from './uses/vue-server'
export * from './uses/solid-marked'
export * from './uses/vue-marked'
export * from './uses/solid-client-marked'
export * from './uses/vue-client-marked'
export * from './uses/dep'
`,
  }

  let located: Promise<Array<string>> | undefined
  const reports = () =>
    (located ??= (async () => {
      const server = await startProtectedDevServer(files, {
        mockAccess: 'off',
      })
      await server.load('/src/entry.ts', {
        skip: /(?:^|\/)node_modules\/|^node:|^\/@vite\//,
      })
      await server.import('/src/entry.ts', 'ssr')
      return reportedImporters(server)
    })())

  test("the client denies every framework's server entry and server-only marker, not the files of a dependency", async () => {
    expectReported(await reports(), 'client', {
      'react server entry': ['src/uses/react-server.ts'],
      'solid server entry': ['src/uses/solid-server.ts'],
      'vue server entry': ['src/uses/vue-server.ts'],
      'solid server-only marker': [
        'src/uses/solid-marked.ts',
        'src/solid-marked.ts',
      ],
      'vue server-only marker': ['src/uses/vue-marked.ts', 'src/vue-marked.ts'],
    })
  })

  test("the server denies every framework's client-only marker, no specifier, and not the files of a dependency", async () => {
    expectReported(await reports(), 'server', {
      'solid client-only marker': [
        'src/uses/solid-client-marked.ts',
        'src/solid-client-marked.ts',
      ],
      'vue client-only marker': [
        'src/uses/vue-client-marked.ts',
        'src/vue-client-marked.ts',
      ],
    })
  })
})

// Without the default exclusion the server's mock rewrite of `dep-pkg/widget`
// fails the SSR import, so the default rows above are not vacuous.
describe('excludeFiles: [] checks the files of a dependency', () => {
  const files = {
    ...dependencyFiles,
    ...dependencyUse,
    'src/entry.ts': `export * from './uses/dep'\n`,
  }

  // Main bug: the client still loads the dependency's server file (KNOWN-BUGS.md).
  test('the client reports the dependency file it denies, and does not load it', async () => {
    const server = await startProtectedDevServer(files, {
      mockAccess: 'off',
      client: { excludeFiles: [] },
    })
    const loaded = await server.load('/src/entry.ts', {
      skip: /^node:|^\/@vite\//,
    })
    expectReported(reportedImporters(server), 'client', {
      'dependency server file': ['src/uses/dep.ts'],
    })
    expect(
      Object.entries(loaded)
        .filter(([, code]) => code.includes('REAL_DEP_SERVER'))
        .map(([url]) => url),
    ).toEqual([])
  })

  // Main bug: the server checks nothing in dev (KNOWN-BUGS.md).
  test('the server reports the dependency file it denies', async () => {
    const server = await startProtectedDevServer(files, {
      mockAccess: 'off',
      server: { excludeFiles: [] },
    })
    await server.import('/src/entry.ts', 'ssr')
    expectReported(reportedImporters(server), 'server', {
      'dependency client file': ['src/uses/dep.ts'],
    })
  })
})

describe('configured patterns', () => {
  const files = {
    ...plainPackage('pg', {
      'index.js': `export default () => 'REAL_pg'\n`,
    }),
    ...plainPackage('pg-pool', {
      'index.js': `export default () => 'REAL_pg-pool'\n`,
    }),
    'src/.server/db.ts': `export const db = () => 'MARK_DEEP_SERVER'\n`,
    'src/.client/ui.ts': `export const ui = () => 'MARK_DEEP_CLIENT'\n`,
    'src/uses/deep-server.ts': `import { db } from '../.server/db'
export const useDeepServer = () => db()
`,
    'src/uses/deep-client.ts': `import { ui } from '../.client/ui'
export const useDeepClient = () => ui()
`,
    'src/uses/postgres.ts': `import pg from 'pg'
export const usePg = () => pg()
`,
    'src/uses/pg-pool.ts': `import pool from 'pg-pool'
export const usePool = () => pool()
`,
    'src/entry.ts': `export * from './uses/deep-server'
export * from './uses/deep-client'
export * from './uses/postgres'
export * from './uses/pg-pool'
`,
  }

  test('a ** glob matches files at any depth under a directory, and an anchored RegExp only the exact specifier', async () => {
    const server = await startProtectedDevServer(files, {
      client: { files: ['**/.server/**'], specifiers: [/^pg$/] },
      mockAccess: 'off',
    })
    await server.load('/src/entry.ts')
    expectReported(reportedImporters(server), 'client', {
      'the deep glob': ['src/uses/deep-server.ts'],
      'the anchored RegExp': ['src/uses/postgres.ts'],
    })
  })
})
