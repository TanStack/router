/**
 * Libraries written with Start APIs, as uncompiled source, in production builds
 * (SPEC J4.16, G11, J4.3): each environment runs its implementation, ids agree,
 * the client holds no server marker, and the shared module is one instance,
 * initialised once, without TDZ errors.
 */
import { describe, expect, test } from 'vitest'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import {
  diagnosticPosition,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  StartBuildError,
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import type { StartBundler } from '../build-harness'

function libraryModule(tag: string, startPackage: string) {
  return `import { createIsomorphicFn, createServerFn } from '${startPackage}'
import { shared } from 'lib-shared'
import { secret } from './secret.js'
globalThis.__inits_${tag} = (globalThis.__inits_${tag} ?? 0) + 1
export const where = createIsomorphicFn()
  .server(() => 'MARK_${tag}_SERVER')
  .client(() => 'MARK_${tag}_CLIENT')
export const fn = createServerFn().handler(async () => secret())
export const sharedToken = () => shared.token
`
}

function library(
  dir: string,
  name: string,
  tag: string,
  options: { peer?: string; dependency?: string; startPackage: string },
) {
  return {
    [`${dir}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: { '.': './index.js' },
      ...(options.peer && { peerDependencies: { [options.peer]: '*' } }),
      ...(options.dependency && {
        dependencies: { [options.dependency]: '*' },
      }),
    }),
    [`${dir}/index.js`]: libraryModule(tag, options.startPackage),
    [`${dir}/secret.js`]: `export const secret = () => 'MARK_${tag}_SECRET'\n`,
  }
}

const files = {
  'node_modules/lib-shared/package.json': JSON.stringify({
    name: 'lib-shared',
    type: 'module',
    exports: { '.': './index.js' },
  }),
  'node_modules/lib-shared/index.js': `globalThis.__inits_SHARED = (globalThis.__inits_SHARED ?? 0) + 1
export const shared = { token: 'MARK_SHARED_' + Math.random() }
`,
  // (a) peer on start-client-core
  ...library('node_modules/lib-peer', 'lib-peer', 'PEER', {
    peer: '@tanstack/start-client-core',
    startPackage: '@tanstack/start-client-core',
  }),
  // (b) no Start peer: the app bundles it explicitly
  ...library('node_modules/lib-bundled', 'lib-bundled', 'BUNDLED', {
    startPackage: '@tanstack/react-start',
  }),
  // (c) the package of (a), linked into node_modules (#8139)
  ...library('packages/lib-linked', 'lib-linked', 'LINKED', {
    peer: '@tanstack/start-client-core',
    startPackage: '@tanstack/start-client-core',
  }),
  // (d) Start under `dependencies`, installed by npm
  ...library('node_modules/lib-deps', 'lib-deps', 'DEPS', {
    dependency: '@tanstack/react-start',
    startPackage: '@tanstack/react-start',
  }),
  // (e) the same in pnpm's store
  ...library(
    'node_modules/.pnpm/lib-deps-pnpm@1.0.0/node_modules/lib-deps-pnpm',
    'lib-deps-pnpm',
    'DEPSPNPM',
    {
      dependency: '@tanstack/react-start',
      startPackage: '@tanstack/react-start',
    },
  ),
  'src/app.ts': `import { shared } from 'lib-shared'
import * as peer from 'lib-peer'
import * as bundled from 'lib-bundled'
import * as linked from 'lib-linked'
import * as deps from 'lib-deps'
import * as depsPnpm from 'lib-deps-pnpm'
export const libraries = { peer, bundled, linked, deps, depsPnpm }
export const appToken = () => shared.token
`,
  'src/client-entry.ts': `export { libraries, appToken } from './app'\n`,
  'src/ssr-entry.ts': `export { libraries, appToken } from './app'
${callByIdExports}`,
}

const tags = {
  peer: 'PEER',
  bundled: 'BUNDLED',
  linked: 'LINKED',
  deps: 'DEPS',
  depsPnpm: 'DEPSPNPM',
}

const bundleExplicitly: Record<
  StartBundler,
  Pick<Parameters<typeof buildStart>[0], 'viteConfig' | 'rsbuildConfig'>
> = {
  vite: {
    viteConfig: {
      environments: { ssr: { resolve: { noExternal: ['lib-bundled'] } } },
    },
  },
  rsbuild: {
    rsbuildConfig: {
      environments: {
        ssr: { source: { include: [/node_modules[\\/]lib-bundled[\\/]/] } },
      },
    },
  },
}

const report = `const report = {}
for (const [name, lib] of Object.entries(entry.libraries)) {
  report[name] = {
    where: lib.where(),
    url: lib.fn.url,
    sameShared: lib.sharedToken() === entry.appToken(),
    inits: globalThis['__inits_' + name.toUpperCase()],
  }
}
report.sharedInits = globalThis.__inits_SHARED
`

describe.each(startBundlers)('%s build', (bundler) => {
  test('a start-client-core peer library, an explicitly bundled library, a symlinked library and libraries with Start under dependencies each run the implementation of each environment, agree on ids and share one module instance', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files,
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      packageJson: {
        name: 'app',
        private: true,
        type: 'module',
        dependencies: {
          'lib-peer': '*',
          'lib-bundled': '*',
          'lib-linked': '*',
          'lib-deps': '*',
          'lib-deps-pnpm': '*',
        },
      },
      symlinks: {
        ...workspacePackageLinks(['@tanstack/start-client-core']),
        'node_modules/lib-linked': 'packages/lib-linked',
        'node_modules/lib-deps-pnpm':
          'node_modules/.pnpm/lib-deps-pnpm@1.0.0/node_modules/lib-deps-pnpm',
      },
      ...bundleExplicitly[bundler],
    })
    for (const tag of Object.values(tags)) {
      expect(
        {
          server: client.where(`MARK_${tag}_SERVER`),
          secret: client.where(`MARK_${tag}_SECRET`),
        },
        tag,
      ).toEqual({ server: 'nowhere', secret: 'nowhere' })
    }
    const clientRun = (
      await client.run(`${requestsOfPrelude}${report}
report.requests = (await requestsOf(entry.libraries.peer.fn)).length
return report`)
    ).result as Record<string, any>
    const ssrRun = (
      await ssr.run(`${callByIdPrelude}${report}
report.byId = {}
report.called = {}
for (const [name, lib] of Object.entries(entry.libraries)) {
  report.byId[name] = await callById(serverFnId(lib.fn))
  report.called[name] = await lib.fn()
}
return report`)
    ).result as Record<string, any>
    for (const [name, tag] of Object.entries(tags)) {
      expect(clientRun[name], `client ${name}`).toEqual({
        where: `MARK_${tag}_CLIENT`,
        url: expect.any(String),
        sameShared: true,
        inits: 1,
      })
      expect(ssrRun[name], `ssr ${name}`).toEqual({
        where: `MARK_${tag}_SERVER`,
        url: clientRun[name].url,
        sameShared: true,
        inits: expect.any(Number),
      })
      expect(ssrRun.byId[name], `by id ${name}`).toBe(`MARK_${tag}_SECRET`)
      expect(ssrRun.called[name], `ssr call ${name}`).toBe(`MARK_${tag}_SECRET`)
    }
    expect(clientRun.sharedInits).toBe(1)
    expect(ssrRun.sharedInits).toBe(1)
    expect(clientRun.requests).toBe(1)
  })
})

const kitFiles = {
  'node_modules/lib-kit/package.json': JSON.stringify({
    name: 'lib-kit',
    type: 'module',
    peerDependencies: { '@tanstack/react-start': '*' },
    exports: { '.': './index.js', './typed': './typed.ts' },
  }),
  'node_modules/lib-kit/base.js': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn({ method: 'GET' })
`,
  'node_modules/lib-kit/auth.js': `import { createMiddleware } from '@tanstack/react-start'
export const auth = createMiddleware({ type: 'function' }).server(({ next }) => next())
`,
  'node_modules/lib-kit/validated.js': `import { base } from './base.js'
export const validated = base.validator((data) => data)
`,
  'node_modules/lib-kit/authed.js': `import { base } from './base.js'
import { auth } from './auth.js'
export const authed = base.middleware([auth])
`,
  'node_modules/lib-kit/index.js': `export { validated } from './validated.js'
export { authed } from './authed.js'
`,
  'node_modules/lib-kit/typed.ts': `import { base } from './base.js'
export const typed = base.validator<(data: unknown) => unknown>((data) => data)
`,
  'src/app.ts': `import { authed, validated } from 'lib-kit'
import { typed } from 'lib-kit/typed'
export const fns = {
  validated: validated.handler(async () => 'MARK_KIT_VALIDATED_SECRET'),
  authed: authed.handler(async () => 'MARK_KIT_AUTHED_SECRET'),
  typed: typed.handler(async () => 'MARK_KIT_TYPED_SECRET'),
}
`,
  'src/client-entry.ts': `export { fns } from './app'\n`,
  'src/ssr-entry.ts': `export { fns } from './app'
${callByIdExports}`,
}

describe.each(startBundlers)(
  '%s build of a two-module Start kit',
  (bundler) => {
    test("the app's handlers on the kit's builders stay on the server, and the client calls them by id", async () => {
      const { client, ssr } = await buildStart({
        bundler,
        files: kitFiles,
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        packageJson: {
          name: 'app',
          private: true,
          type: 'module',
          dependencies: { 'lib-kit': '*' },
        },
      })
      const names = ['validated', 'authed', 'typed']
      for (const name of names) {
        expect(
          client.where(`MARK_KIT_${name.toUpperCase()}_SECRET`),
          name,
        ).toBe('nowhere')
      }
      const urls = (
        await client.run(
          `return Object.fromEntries(Object.entries(entry.fns).map(([name, fn]) => [name, fn.url]))`,
        )
      ).result as Record<string, unknown>
      const called = (
        await ssr.run(`${callByIdPrelude}const called = {}
for (const [name, url] of Object.entries(${JSON.stringify(urls)})) {
  called[name] = await callById(serverFnId(url))
}
return called`)
      ).result
      expect(called).toEqual(
        Object.fromEntries(
          names.map((name) => [name, `MARK_KIT_${name.toUpperCase()}_SECRET`]),
        ),
      )
    })

    // `withInput` is no builder method the compiler recognises, so it cannot
    // follow `legacy` back to `createServerFn`, and `legacy.handler(...)`
    // would otherwise ship the handler's text to the client. The library
    // module isn't compiled (its text names no Start API): the build fails
    // at the app's use instead, naming the library's module and the method,
    // whatever carries the value there (a further link, a join, a factory),
    // and whatever other use comes first (in erased server code).
    test.each([
      {
        name: 'a handler on it',
        lib: `export const legacy = base.withInput((data) => data)`,
        app: `import { legacy } from 'lib-kit'
export const fn = legacy.handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy.handler',
      },
      {
        name: 'a handler on it, after a use in a handler',
        lib: `export const legacy = base.withInput((data) => data)`,
        app: `import { createServerFn } from '@tanstack/react-start'
import { legacy } from 'lib-kit'
export const a = createServerFn().handler(async () => { void legacy; return 1 })
export const fn = legacy.handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy.handler',
      },
      {
        name: 'a handler on it, after a use in a server-only fn',
        lib: `export const legacy = base.withInput((data) => data)`,
        app: `import { createServerOnlyFn } from '@tanstack/react-start'
import { legacy } from 'lib-kit'
export const a = createServerOnlyFn(() => legacy)
export const fn = legacy.handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy.handler',
      },
      {
        name: 'a link after the method',
        lib: `import { auth } from './auth.js'
export const legacy = base.withInput((data) => data).middleware([auth])`,
        app: `import { legacy } from 'lib-kit'
export const fn = legacy.handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy.handler',
      },
      {
        name: 'a join of two',
        lib: `export const legacy = Math.random() > 0.5 ? base.withInput((d) => d) : base.withInput((d) => d)`,
        app: `import { legacy } from 'lib-kit'
export const fn = legacy.handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy.handler',
      },
      {
        name: 'a factory returning it',
        lib: `export const legacy = () => base.withInput((data) => data)`,
        app: `import { legacy } from 'lib-kit'
export const fn = legacy().handler(async () => 'MARK_KIT_LEGACY_SECRET')
`,
        at: 'legacy().handler',
      },
    ])(
      'a builder chain through a method the compiler does not recognise fails the client build at the use instead of shipping the handler: $name',
      async ({ lib, app, at }) => {
        const error: unknown = await buildStart({
          bundler,
          files: {
            'node_modules/lib-kit/package.json':
              kitFiles['node_modules/lib-kit/package.json'],
            'node_modules/lib-kit/base.js':
              kitFiles['node_modules/lib-kit/base.js'],
            'node_modules/lib-kit/auth.js':
              kitFiles['node_modules/lib-kit/auth.js'],
            'node_modules/lib-kit/index.js': `import { base } from './base.js'\n${lib}\n`,
            'src/app.ts': app,
            // (the harness passes the entry's namespace on, which the
            // compiler refuses while it exports such a builder)
            'src/client-entry.ts': `import './app'\n`,
          },
          entry: 'src/client-entry.ts',
          packageJson: {
            name: 'app',
            private: true,
            type: 'module',
            dependencies: { 'lib-kit': '*' },
          },
        }).then(
          (build) =>
            expect.fail(
              `the build succeeded; the handler's text is ${build.client.where('MARK_KIT_LEGACY_SECRET')} in the client bundle`,
            ),
          (e: unknown) => e,
        )
        if (!(error instanceof StartBuildError)) {
          throw error
        }
        const { text } = expectDiagnostic(error.diagnostics, {
          severity: 'error',
          file: 'src/app.ts',
          root: error.root,
          position: diagnosticPosition(app, at),
        })
        expect(text).toContain(
          'made in node_modules/lib-kit/index.js by calling `.withInput()`',
        )
      },
    )

    // Nothing is attached to such a builder where it is only re-exported or
    // tested: those compile, and the re-exporter's importers are judged at
    // their own uses. (The runtime builder has no `withInput`: the client
    // build is what this tests.)
    test('a builder chain through a method the compiler does not recognise, re-exported or tested, builds', async () => {
      const { client } = await buildStart({
        bundler,
        files: {
          'node_modules/lib-kit/package.json':
            kitFiles['node_modules/lib-kit/package.json'],
          'node_modules/lib-kit/base.js':
            kitFiles['node_modules/lib-kit/base.js'],
          'node_modules/lib-kit/index.js': `import { base } from './base.js'
export const legacy = base.withInput((data) => 'MARK_KIT_LEGACY_INPUT')
`,
          'src/app.ts': `import { legacy } from 'lib-kit'
export { legacy }
export const kind = typeof legacy
`,
          'src/client-entry.ts': `export { kind } from './app'\n`,
        },
        entry: 'src/client-entry.ts',
        packageJson: {
          name: 'app',
          private: true,
          type: 'module',
          dependencies: { 'lib-kit': '*' },
        },
      })
      expect(client.where('MARK_KIT_LEGACY_INPUT')).not.toBe('nowhere')
    })

    // A finished isomorphic fn or middleware takes no more server code, so a
    // method the compiler does not know, called on it in another module,
    // leaves nothing for the importer to follow.
    test('a finished isomorphic fn or middleware through a method the compiler does not know, in another module, builds', async () => {
      const { client } = await buildStart({
        bundler,
        files: {
          'src/iso.ts': `import { createIsomorphicFn, createMiddleware } from '@tanstack/react-start'
export const getTheme = createIsomorphicFn().server(() => 'server').client(() => 'client')
export const auth = createMiddleware({ type: 'function' }).server(({ next }) => next())
`,
          'src/derived.ts': `import { auth, getTheme } from './iso'
export const bound = getTheme.bind(null)
export const described = auth.toString()
`,
          'src/client-entry.ts': `import { bound, described } from './derived'
export const read = () => ({ theme: bound(), described: typeof described })
`,
        },
        entry: 'src/client-entry.ts',
      })
      expect((await client.run(`return entry.read()`)).result).toEqual({
        theme: 'client',
        described: 'string',
      })
    })
  },
)
