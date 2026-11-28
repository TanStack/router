/**
 * Route generator scenarios on a running dev server, per bundler: a route
 * file created, renamed, moved or deleted keeps its `createFileRoute(path)`
 * in line with its location and its other code, the live routes follow, each
 * component loads on navigation, and edits of shown routes are hot updates.
 */
import { rename, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  appEntry,
  createFileRouteCall,
  expectLoadedOnNavigation,
  expectRouteFile,
  generatorDevApp,
  rootRoute,
  route,
  scriptHolds,
} from './generator-dev-app'
import type {
  Bundler,
  DiagnosticsMark,
  GeneratorDevApp,
  GeneratorDevAppOptions,
  LiveRoute,
} from './generator-dev-app'

const rootLive: LiveRoute = { id: '__root__', fullPath: '/', parent: undefined }

const live = (id: string, fullPath = id): LiveRoute => ({
  id,
  fullPath,
  parent: '__root__',
})

const index = { 'routes/index.tsx': route('/', 'MARK_INDEX') }
const atIndex = { pathname: '/', shows: 'MARK_INDEX' }

/** The edit shows without a page load. */
async function expectHotUpdate(
  app: GeneratorDevApp,
  files: Record<string, string>,
  expected: string | RegExp,
) {
  const loads = app.page.loads()
  await app.edit(files)
  await app.page.waitForText(expected, { selector: '#app' })
  expect(app.page.loads(), 'page loads').toBe(loads)
}

/** The app reported `file` since `since`, on any channel (SPEC G5, §5.7). */
function expectReported(
  app: GeneratorDevApp,
  since: DiagnosticsMark,
  file: string,
) {
  expectDiagnostic(app.diagnostics(since), {
    severity: ['error', 'warning'],
    file,
    root: app.root,
  })
}

function expectNoErrorsSince(app: GeneratorDevApp, since: DiagnosticsMark) {
  expect(
    findDiagnostics(app.diagnostics(since), { severity: 'error' }).map(
      ({ text }) => text,
    ),
  ).toEqual([])
}

/**
 * `routes/bar.tsx` deleted, then created again, leaves and rejoins the live
 * routes, served each time, with no error reported.
 */
async function expectDeletedAndCreatedAgain(
  options: Omit<GeneratorDevAppOptions, 'files'> & {
    files?: Record<string, string>
  },
) {
  const app = await generatorDevApp({
    ...options,
    files: {
      ...index,
      'routes/bar.tsx': route('/bar', 'MARK_BAR'),
      ...options.files,
    },
  })
  await app.visit('/bar', 'MARK_BAR')
  const deleting = app.mark()
  await app.edit({ 'routes/bar.tsx': null })
  await app.visit('/', 'MARK_INDEX')
  expect(await app.routes()).toEqual([rootLive, live('/')])

  await app.edit({ 'routes/bar.tsx': route('/bar', 'MARK_BAR_AGAIN') })
  await app.visit('/bar', 'MARK_BAR_AGAIN')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/bar')])
  expectNoErrorsSince(app, deleting)
}

export function describeRouteFileUpkeep(bundler: Bundler) {
  describe(`route generator in ${bundler} dev`, () => {
    test('a created empty route file is scaffolded from the route template, joins the live routes and loads its component on navigation', async () => {
      const app = await generatorDevApp({
        bundler,
        files: index,
        pluginOptions: {
          customScaffolding: {
            routeTemplate:
              '%%tsrImports%%\n\n%%tsrExportStart%%{\n  component: () => <p>MARK_SCAFFOLD</p>,\n}%%tsrExportEnd%%\n',
          },
        },
      })
      await app.edit({ 'routes/posts.tsx': '' })

      expect(createFileRouteCall(await app.read('routes/posts.tsx')).path).toBe(
        '/posts',
      )
      await expectLoadedOnNavigation(app, atIndex, '/posts', 'MARK_SCAFFOLD')
      expect(await app.routes()).toEqual([rootLive, live('/'), live('/posts')])
      expect(app.errors()).toEqual([])
    })

    test('a created route file with another path gets its own path, keeps its code, and loads its component on navigation', async () => {
      const app = await generatorDevApp({ bundler, files: index })
      await app.edit({ 'routes/posts.tsx': route('/wrong', 'MARK_POSTS') })

      await expectRouteFile(
        app,
        'routes/posts.tsx',
        '/posts',
        route('/wrong', 'MARK_POSTS'),
      )
      await expectLoadedOnNavigation(app, atIndex, '/posts', 'MARK_POSTS')
      expect(await app.routes()).toEqual([rootLive, live('/'), live('/posts')])
      expect(app.errors()).toEqual([])
    })

    // Source: issues #4437 (rename), #4440 (Rsbuild).
    test('a renamed route file gets its new path and keeps its code, and the app serves it at that path only', async () => {
      const app = await generatorDevApp({
        bundler,
        files: {
          ...index,
          'routes/about.tsx': route('/about', 'MARK_ABOUT'),
        },
      })
      await app.rename('routes/about.tsx', 'routes/info.tsx')
      await app.settle()

      await expectRouteFile(
        app,
        'routes/info.tsx',
        '/info',
        route('/about', 'MARK_ABOUT'),
      )
      await expectLoadedOnNavigation(app, atIndex, '/info', 'MARK_ABOUT')
      expect(await app.routes()).toEqual([rootLive, live('/'), live('/info')])
      expect(app.errors()).toEqual([])
    })

    // Source: issue #4343 (moving a route file into a folder), #4389.
    test('a route file moved into a folder and renamed to its index gets each new path', async () => {
      const app = await generatorDevApp({
        bundler,
        files: { ...index, 'routes/hi.tsx': route('/hi', 'MARK_HI') },
      })
      await app.rename('routes/hi.tsx', 'routes/test/hi.tsx')
      await app.settle()
      await expectRouteFile(
        app,
        'routes/test/hi.tsx',
        '/test/hi',
        route('/hi', 'MARK_HI'),
      )
      await expectLoadedOnNavigation(app, atIndex, '/test/hi', 'MARK_HI')
      expect(await app.routes()).toEqual([
        rootLive,
        live('/'),
        live('/test/hi'),
      ])

      await app.rename('routes/test/hi.tsx', 'routes/test/index.tsx')
      await app.settle()
      await expectRouteFile(
        app,
        'routes/test/index.tsx',
        '/test/',
        route('/hi', 'MARK_HI'),
      )
      await expectLoadedOnNavigation(app, atIndex, '/test/', 'MARK_HI')
      expect(await app.routes()).toEqual([rootLive, live('/'), live('/test/')])
      expect(app.errors()).toEqual([])
    })

    // Source: issues #4445, #4459 (deleted route file, Rsbuild).
    test('a deleted route file leaves the live routes', async () => {
      const app = await generatorDevApp({
        bundler,
        files: { ...index, 'routes/bar.tsx': route('/bar', 'MARK_BAR') },
      })
      await app.visit('/bar', 'MARK_BAR')
      const deleting = app.mark()
      await app.edit({ 'routes/bar.tsx': null })

      await app.visit('/', 'MARK_INDEX')
      expect(await app.routes()).toEqual([rootLive, live('/')])
      expectNoErrorsSince(app, deleting)
    })

    test('a route file deleted and created again is served', async () => {
      await expectDeletedAndCreatedAgain({ bundler })
    })

    if (bundler !== 'vite') {
      test('a route file deleted and created again is served when the route tree is generated into a linked directory', async () => {
        await expectDeletedAndCreatedAgain({
          bundler,
          files: {
            'main.tsx': appEntry('./generated/routeTree.gen'),
            'physical/.keep': '',
          },
          symlinks: { generated: 'physical' },
          pluginOptions: (root) => ({
            generatedRouteTree: path.join(root, 'generated/routeTree.gen.ts'),
          }),
        })
      })

      // The deletion's compile must not resolve the deleted file. (Without
      // lazy compilation: with it and `bail`, Rspack 2.3.1–2.3.3 fails on the
      // deleted module's loaded `import()`; upstream, not filed yet.)
      test('a route file deleted and created again is served when the compilation stops at its first error (bail)', async () => {
        await expectDeletedAndCreatedAgain({
          bundler,
          bail: true,
          rsbuild: { dev: { lazyCompilation: false } },
        })
      })
    }

    // Source: #6775 (reload loop).
    test('an edit of a route component the page shows is a hot update, and the dev server settles', async () => {
      const app = await generatorDevApp({ bundler, files: index })
      await app.visit('/', 'MARK_INDEX')
      await expectHotUpdate(
        app,
        { 'routes/index.tsx': route('/', 'MARK_EDITED') },
        'MARK_EDITED',
      )
      expect(app.errors()).toEqual([])
    })

    test('a route created while the page runs, navigated to as soon as the live router has it, loads its component on navigation', async () => {
      const app = await generatorDevApp({ bundler, files: index })
      await app.visit('/', 'MARK_INDEX')
      await app.write({ 'routes/posts.tsx': route('/posts', 'MARK_POSTS') })
      await app.page.page.waitForFunction(
        () => !!(window as any).__APP_ROUTER__?.routesById['/posts'],
        undefined,
        { timeout: 20_000 },
      )
      expect(
        (await app.scripts())
          .filter((script) => scriptHolds(script, 'MARK_POSTS'))
          .map((script) => script.url),
      ).toEqual([])
      await app.navigate('/posts', 'MARK_POSTS')
      await app.settle()
      expect(
        (await app.scripts()).some((script) =>
          scriptHolds(script, 'MARK_POSTS'),
        ),
      ).toBe(true)
      expect(app.errors()).toEqual([])
    })

    // SPEC J1.10
    test('a route file created, edited and deleted under a physical() mount outside the routes directory reaches the live routes', async () => {
      await expectPhysicalMountRouteFile(bundler)
    })

    test('a route file created under a physical() mount outside the routes directory reaches the live routes when the dev server starts with an up-to-date route tree', async () => {
      await expectPhysicalMountRouteFile(bundler, { upToDateTree: true })
    })
  })
}

export function describeCreatedRoutes(bundler: Bundler) {
  describe(`created routes in ${bundler} dev`, () => {
    test('an edit of a created route the page shows is a hot update', async () => {
      const app = await generatorDevApp({ bundler, files: index })
      await app.edit({ 'routes/posts.tsx': route('/posts', 'MARK_POSTS') })
      await app.visit('/posts', 'MARK_POSTS')
      await expectHotUpdate(
        app,
        { 'routes/posts.tsx': route('/posts', 'MARK_EDITED') },
        'MARK_EDITED',
      )
      expect(app.errors()).toEqual([])
    })

    test('an edit of a renamed route the page shows is a hot update', async () => {
      const app = await generatorDevApp({
        bundler,
        files: {
          ...index,
          'routes/about.tsx': route('/about', 'MARK_ABOUT'),
        },
      })
      await app.rename('routes/about.tsx', 'routes/info.tsx')
      await app.settle()
      await app.visit('/info', 'MARK_ABOUT')
      await expectHotUpdate(
        app,
        { 'routes/info.tsx': route('/info', 'MARK_EDITED') },
        'MARK_EDITED',
      )
      expect(app.errors()).toEqual([])
    })

    test('an edit of the root route after a route was created is a hot update', async () => {
      const app = await generatorDevApp({ bundler, files: index })
      await app.edit({ 'routes/posts.tsx': route('/posts', 'MARK_POSTS') })
      await app.visit('/posts', 'MARK_POSTS')
      await expectHotUpdate(
        app,
        {
          'routes/__root.tsx': rootRoute.replace(
            'MARK_ROOT',
            'MARK_ROOT_EDITED',
          ),
        },
        /MARK_ROOT_EDITED[\s\S]*MARK_POSTS/,
      )
      expect(app.errors()).toEqual([])
    })
  })

  describe(`route generator failures in ${bundler} dev`, () => {
    test('a route file broken by an edit is reported, and fixing it brings the route back', async () => {
      const app = await generatorDevApp({
        bundler,
        files: {
          ...index,
          'routes/posts.tsx': route('/posts', 'MARK_POSTS'),
        },
      })
      const breaking = app.mark()
      await app.edit({ 'routes/posts.tsx': 'export const Route = (' })
      expectReported(app, breaking, 'routes/posts.tsx')

      const fixing = app.mark()
      await app.edit({ 'routes/posts.tsx': route('/posts', 'MARK_FIXED') })
      await expectLoadedOnNavigation(app, atIndex, '/posts', 'MARK_FIXED')
      expect(await app.routes()).toEqual([rootLive, live('/'), live('/posts')])
      expectNoErrorsSince(app, fixing)
    })

    test.each(createdBrokenRouteFiles)(
      'a created route file the generator $name is reported, and fixing it adds the route',
      async ({ initial }) => {
        await expectCreatedBrokenRouteFileFixed(bundler, initial)
      },
    )
  })
}

const createdBrokenRouteFiles = [
  { name: 'cannot parse', initial: 'export const Route = (' },
  {
    name: 'finds no Route export in',
    initial: `import { createFileRoute } from '@tanstack/react-router'\n`,
  },
]

/**
 * `routes/posts.tsx` created as `initial` is reported and left out; fixed
 * (with another path), it joins the live routes with its own path.
 */
async function expectCreatedBrokenRouteFileFixed(
  bundler: Bundler,
  initial: string,
) {
  const app = await generatorDevApp({ bundler, files: index })
  const creating = app.mark()
  await app.edit({ 'routes/posts.tsx': initial })
  expectReported(app, creating, 'routes/posts.tsx')
  await app.visit('/', 'MARK_INDEX')
  expect(await app.routes()).toEqual([rootLive, live('/')])

  const fixing = app.mark()
  await app.edit({ 'routes/posts.tsx': route('/wrong', 'MARK_POSTS') })
  await expectRouteFile(
    app,
    'routes/posts.tsx',
    '/posts',
    route('/wrong', 'MARK_POSTS'),
  )
  await expectLoadedOnNavigation(app, atIndex, '/posts', 'MARK_POSTS')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/posts')])
  expectNoErrorsSince(app, fixing)
}

/**
 * A route file created (with another path), edited and deleted under a
 * `physical()` mount reaches the live routes each time; `upToDateTree`: the
 * app starts with the tree a first dev server wrote (a committed tree).
 */
async function expectPhysicalMountRouteFile(
  bundler: Bundler,
  { upToDateTree = false } = {},
) {
  const appOptions: GeneratorDevAppOptions = {
    bundler,
    links: ['@tanstack/virtual-file-routes'],
    pluginOptions: (root) => ({
      virtualRouteConfig: routesTs(bundler, root),
    }),
    files: {
      'routes.ts': `import { index, physical, rootRoute } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [
  index('index.tsx'),
  physical('/feature', '../features'),
])
`,
      ...index,
      'features/a.tsx': route('/feature/a', 'MARK_A'),
    },
  }
  let tree: string | undefined
  if (upToDateTree) {
    const first = await generatorDevApp(appOptions)
    tree = await first.read('routeTree.gen.ts')
    await first.stop()
  }
  const app = await generatorDevApp({
    ...appOptions,
    files: {
      ...appOptions.files,
      ...(tree !== undefined && { 'routeTree.gen.ts': tree }),
    },
  })
  if (tree !== undefined) {
    expect(await app.read('routeTree.gen.ts')).toBe(tree)
  }
  await app.edit({ 'features/b.tsx': route('/wrong', 'MARK_B') })
  await expectRouteFile(
    app,
    'features/b.tsx',
    '/feature/b',
    route('/wrong', 'MARK_B'),
  )
  await expectLoadedOnNavigation(app, atIndex, '/feature/b', 'MARK_B')
  expect(await app.routes()).toEqual([
    rootLive,
    live('/'),
    live('/feature/a'),
    live('/feature/b'),
  ])

  await expectHotUpdate(
    app,
    { 'features/b.tsx': route('/feature/b', 'MARK_B_EDITED') },
    'MARK_B_EDITED',
  )

  await app.edit({ 'features/b.tsx': null })
  await app.visit('/', 'MARK_INDEX')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/feature/a')])
  expect(app.errors()).toEqual([])
}

export function describeGeneratorWatching(bundler: Bundler) {
  describe(`route generator watching in ${bundler} dev`, () => {
    test('closing the dev server stops the generator: a route file created afterwards is left as it is, and the route tree with it', async () => {
      await expectGeneratorStopsWithServer(bundler)
    })
  })
}

/** Until the live router has a route at `fullPath`. */
async function waitForLiveRoute(
  app: GeneratorDevApp,
  fullPath: string,
  timeout = 20_000,
) {
  await app.page.page.waitForFunction(
    (wanted) =>
      Object.values((window as any).__APP_ROUTER__?.routesById ?? {}).some(
        (liveRoute: any) => liveRoute.fullPath === wanted,
      ),
    fullPath,
    { timeout },
  )
}

/** The Rspack plugin resolves relative paths from the working directory. */
const routesTs = (bundler: Bundler, root: string) =>
  bundler === 'vite'
    ? './routes.ts'
    : path.relative(process.cwd(), path.join(root, 'routes.ts'))

const virtualRouteConfig = (children: string) =>
  `import { index, rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [${children}])
`

/** A route added to the virtual route config joins the live routes and is served. */
export async function expectVirtualRouteConfigEdit(bundler: Bundler) {
  const app = await generatorDevApp({
    bundler,
    links: ['@tanstack/virtual-file-routes'],
    pluginOptions: (root) => ({
      virtualRouteConfig: routesTs(bundler, root),
    }),
    files: {
      'routes.ts': virtualRouteConfig(`index('index.tsx')`),
      ...index,
      'routes/contact.tsx': route('/contact', 'MARK_CONTACT'),
    },
  })
  expect(await app.routes()).toEqual([rootLive, live('/')])

  await app.write({
    'routes.ts': virtualRouteConfig(
      `index('index.tsx'), route('/contact', 'contact.tsx')`,
    ),
  })
  await waitForLiveRoute(app, '/contact')
  await app.visit('/contact', 'MARK_CONTACT')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/contact')])
}

/**
 * `routes/contact.tsx`, first a plain module the index route imports (with
 * `linked`, a symlink the generator scans), then added to the config without
 * changing the file: compiled as a route, its component loads on navigation.
 */
export async function expectRegistryChangeRecompilesRoute(
  bundler: Bundler,
  linked: boolean,
) {
  const contact = route('/contact', 'MARK_CONTACT')
  const app = await generatorDevApp({
    bundler,
    links: ['@tanstack/virtual-file-routes'],
    pluginOptions: (root) => ({
      virtualRouteConfig: routesTs(bundler, root),
    }),
    files: {
      'routes.ts': virtualRouteConfig(`index('index.tsx')`),
      'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Route as ContactRoute } from './contact'
export const Route = createFileRoute('/')({
  component: () => <p>MARK_INDEX {ContactRoute.id}</p>,
})
`,
      ...(linked
        ? { 'linked/contact.tsx': contact }
        : { 'routes/contact.tsx': contact }),
    },
    ...(linked && {
      symlinks: { 'routes/contact.tsx': 'linked/contact.tsx' },
    }),
  })
  await app.visit('/', 'MARK_INDEX')
  expect(await app.routes()).toEqual([rootLive, live('/')])

  await app.write({
    'routes.ts': virtualRouteConfig(
      `index('index.tsx'), route('/contact', 'contact.tsx')`,
    ),
  })
  await waitForLiveRoute(app, '/contact')
  await app.visit('/', 'MARK_INDEX')
  expect(
    (await app.scripts())
      .filter((script) => scriptHolds(script, 'MARK_CONTACT'))
      .map((script) => script.url),
  ).toEqual([])
  await app.navigate('/contact', 'MARK_CONTACT')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/contact')])
  expect(app.errors()).toEqual([])
}

/**
 * The route file's symlink replaced atomically by one to another target (the
 * file changes, not its text): the new target is served as the route.
 */
export async function expectRetargetedSymlinkServedAsRoute(bundler: Bundler) {
  const app = await generatorDevApp({
    bundler,
    files: {
      ...index,
      'linked/one.tsx': route('/contact', 'MARK_ONE'),
      'linked/two.tsx': route('/contact', 'MARK_TWO'),
    },
    symlinks: { 'routes/contact.tsx': 'linked/one.tsx' },
  })
  await expectLoadedOnNavigation(app, atIndex, '/contact', 'MARK_ONE')

  const pending = path.join(app.root, 'pending-link')
  await symlink(path.join(app.root, 'linked/two.tsx'), pending)
  await rename(pending, path.join(app.root, 'routes/contact.tsx'))
  await app.settle()
  await expectLoadedOnNavigation(app, atIndex, '/contact', 'MARK_TWO')
  expect(app.errors()).toEqual([])
}

const contactConfig = (contact: string) =>
  virtualRouteConfig(`index('index.tsx'), route('${contact}', 'contact.tsx')`)

/**
 * `contact.tsx` mounted at `/contact`, kept unsplit by `splitBehavior` for
 * that id; its id is a binding the generator leaves as is, so remounting it
 * changes its route id, not its text. Opened at `/`, which holds it.
 */
async function routeIdChangeApp(
  bundler: Bundler,
  options: Pick<GeneratorDevAppOptions, 'webpack' | 'persistentCache'>,
) {
  const app = await generatorDevApp({
    bundler,
    links: ['@tanstack/virtual-file-routes'],
    ...options,
    pluginOptions: (root) => ({
      virtualRouteConfig: routesTs(bundler, root),
      codeSplittingOptions: {
        splitBehavior: ({ routeId }) =>
          routeId === '/contact' ? [['loader']] : undefined,
      },
    }),
    files: {
      'routes.ts': contactConfig('/contact'),
      ...index,
      'routes/contact.tsx': `import { createFileRoute } from '@tanstack/react-router'
const id = '/contact' as any
export const Route = createFileRoute(id)({
  component: Page,
})
function Page() {
  return <p>MARK_CONTACT</p>
}
`,
    },
  })
  const holdingContact = async () =>
    (await app.scripts())
      .filter((script) => scriptHolds(script, 'MARK_CONTACT'))
      .map((script) => script.url)
  await app.visit('/', 'MARK_INDEX')
  expect(await holdingContact()).not.toEqual([])
  return { app, holdingContact }
}

/** Recompiled with its new id's groupings: the component loads on navigation. */
async function expectContactAtAbout(
  app: GeneratorDevApp,
  holdingContact: () => Promise<Array<string>>,
) {
  await app.visit('/', 'MARK_INDEX')
  expect(await app.routes()).toEqual([rootLive, live('/'), live('/about')])
  expect(await holdingContact()).toEqual([])
  await app.navigate('/about', 'MARK_CONTACT')
  expect(app.errors()).toEqual([])
}

/** Remounting `contact.tsx` at `/about` recompiles it with its new id. */
export async function expectRouteIdChangeRebuildsRoute(
  bundler: Bundler,
  options: {
    /** The route file is rewritten unchanged in the same edit. */
    rewritten?: boolean
    webpack?: GeneratorDevAppOptions['webpack']
  } = {},
) {
  const { app, holdingContact } = await routeIdChangeApp(bundler, {
    webpack: options.webpack,
  })
  const contact = await app.read('routes/contact.tsx')
  await app.edit({
    'routes.ts': contactConfig('/about'),
    ...(options.rewritten && { 'routes/contact.tsx': contact }),
  })
  expect(await app.read('routes/contact.tsx')).toBe(contact)
  await expectContactAtAbout(app, holdingContact)
  return app
}

/**
 * The same after a start from the persistent cache, made while it runs or
 * (`whileDown`) before it starts.
 */
export async function expectRouteIdChangeAfterWarmStart(
  bundler: 'webpack' | 'rsbuild',
  whileDown: boolean,
) {
  const { app, holdingContact } = await routeIdChangeApp(bundler, {
    persistentCache: true,
  })
  const config = { 'routes.ts': contactConfig('/about') }
  if (whileDown) {
    await app.restart(config)
  } else {
    await app.restart()
    await app.visit('/', 'MARK_INDEX')
    expect(await holdingContact()).not.toEqual([])
    await app.edit(config)
  }
  await expectContactAtAbout(app, holdingContact)
}

const virtualSubtree = (children: string) =>
  `import { defineVirtualSubtreeConfig, index, route } from '@tanstack/virtual-file-routes'
export default defineVirtualSubtreeConfig([${children}])
`

/** A route added to a `__virtual.ts` subtree joins the live routes and is served. */
export async function expectVirtualSubtreeEdit(bundler: Bundler) {
  const app = await generatorDevApp({
    bundler,
    links: ['@tanstack/virtual-file-routes'],
    files: {
      ...index,
      'routes/posts/__virtual.ts': virtualSubtree(`index('home.tsx')`),
      'routes/posts/home.tsx': route('/posts/', 'MARK_HOME'),
      'routes/posts/details.tsx': route('/posts/$id', 'MARK_DETAILS'),
    },
  })
  await app.visit('/posts/', 'MARK_HOME')
  expect(
    (await app.routes()).map((liveRoute) => liveRoute.fullPath),
  ).not.toContain('/posts/$id')

  await app.write({
    'routes/posts/__virtual.ts': virtualSubtree(
      `index('home.tsx'), route('$id', 'details.tsx')`,
    ),
  })
  await waitForLiveRoute(app, '/posts/$id')
  await app.visit('/posts/1', 'MARK_DETAILS')
}

/**
 * Closing the dev server stops the generator (SPEC J1.10). Absence is watched
 * for at least three times the running generator's first reaction.
 */
async function expectGeneratorStopsWithServer(bundler: Bundler) {
  const quietFor = 1500
  const app = await generatorDevApp({ bundler, files: index })
  const started = Date.now()
  await app.edit({ 'routes/posts.tsx': '' })
  const reaction = Date.now() - started
  expect(createFileRouteCall(await app.read('routes/posts.tsx')).path).toBe(
    '/posts',
  )
  const tree = await app.read('routeTree.gen.ts')
  await app.stop()
  await writeFile(path.join(app.root, 'routes/later.tsx'), '')
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(quietFor, 3 * reaction)),
  )
  expect(
    await app.read('routes/later.tsx'),
    'a route file created after the dev server closed',
  ).toBe('')
  expect(
    await app.read('routeTree.gen.ts'),
    'the route tree after the dev server closed',
  ).toBe(tree)
}
