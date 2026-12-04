/**
 * Start reads the app from the bundler's root as the app configures it,
 * relative or through a symbolic link, and builds it as its absolute directory
 * (SPEC J4.16).
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { callByIdExports, callByIdPrelude } from '../build-harness'
import { buildStart } from '../build-start'
import { rejection, reportedImporters } from '../importProtection/start-apps'
import {
  rootDocument,
  routerFile,
  serveStartBuild,
  startPageEntries,
} from './start-compose-app'
import type { StartBuildOptions } from '../build-harness'

const hoistedLibrary: Pick<
  StartBuildOptions,
  'workspace' | 'packageJson' | 'files' | 'entry'
> = {
  workspace: {
    app: 'repo/apps/web',
    files: {
      'repo/package.json': JSON.stringify({ name: 'monorepo', private: true }),
      'repo/node_modules/server-fn-lib/package.json': JSON.stringify({
        name: 'server-fn-lib',
        type: 'module',
        exports: './index.js',
        peerDependencies: { '@tanstack/react-start': '*' },
      }),
      'repo/node_modules/server-fn-lib/index.js': `import { createServerFn } from '@tanstack/react-start'
export const libFn = createServerFn().handler(async () => 'MARK_LIB_HANDLER')
`,
    },
    symlinks: { 'link/web': 'repo/apps/web' },
  },
  packageJson: {
    name: 'web',
    private: true,
    type: 'module',
    dependencies: { 'server-fn-lib': '*' },
  },
  files: { 'src/entry.ts': `export { libFn } from 'server-fn-lib'\n` },
  entry: 'src/entry.ts',
}

describe('Vite build of an app whose Start library is hoisted above it', () => {
  test.each<{ name: string; options: Partial<StartBuildOptions> }>([
    { name: 'a relative root', options: { viteConfig: { root: '.' } } },
    {
      name: 'a root through a symbolic link',
      options: { root: (app) => path.join(app, '../../../link/web') },
    },
  ])("$name: the library's server fn runs during SSR", async ({ options }) => {
    const { ssr } = await buildStart({ ...hoistedLibrary, ...options })
    expect((await ssr.run(`return await entry.libFn()`)).result).toBe(
      'MARK_LIB_HANDLER',
    )
  })
})

const pageApp = {
  files: {
    ...startPageEntries,
    'src/router.ts': routerFile,
    'src/routes/__root.tsx': rootDocument(),
    'src/fn.ts': `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_FN')
`,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { fn } from '../fn'
export const Route = createFileRoute('/')({
  loader: () => fn(),
  component: () => <p>{'MARK_INDEX ' + Route.useLoaderData()}</p>,
})
`,
    'src/client-entry.ts': `export {}\n`,
    'src/ssr-entry.ts': `export { fn } from './fn'
${callByIdExports}`,
  },
  entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
}

describe('Rsbuild build of an app with a configured root', () => {
  test.each<{ name: string; options: Partial<StartBuildOptions> }>([
    { name: 'an absolute root', options: {} },
    { name: 'a relative root', options: { rsbuildConfig: { root: '.' } } },
  ])(
    '$name: renders its page and serves its server fn by id',
    async ({ options }) => {
      const build = await buildStart({
        bundler: 'rsbuild',
        ...pageApp,
        ...options,
      })
      const response = await (await serveStartBuild(build)).fetch('/')
      expect({
        status: response.status,
        html: await response.text(),
        byId: (
          await build.ssr.run(
            `${callByIdPrelude}return await callById(serverFnId(entry.fn))`,
          )
        ).result,
      }).toEqual({
        status: 200,
        html: expect.stringContaining('MARK_INDEX MARK_FN'),
        byId: 'MARK_FN',
      })
    },
  )
})

describe('Vite build with a relative root', () => {
  test('a client.specifiers import of a package under src/node_modules is denied', async () => {
    const error = await rejection(
      buildStart({
        viteConfig: { root: '.' },
        files: {
          'node_modules/secret-pkg/package.json': JSON.stringify({
            name: 'secret-pkg',
            type: 'module',
            exports: './index.js',
          }),
          'node_modules/secret-pkg/index.js': `export const secret = () => 'MARK_SECRET'\n`,
          'src/node_modules/local-lib/package.json': JSON.stringify({
            name: 'local-lib',
            type: 'module',
            exports: './index.js',
          }),
          'src/node_modules/local-lib/index.js': `import { secret } from 'secret-pkg'\nexport const read = () => secret()\n`,
          'src/entry.ts': `export { read } from 'local-lib'\n`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { client: { specifiers: ['secret-pkg'] } } },
      }),
    )
    expect(reportedImporters(error)).toContainEqual(
      expect.stringMatching(/^client src\/node_modules\/local-lib\/index\.js/),
    )
  })
})
