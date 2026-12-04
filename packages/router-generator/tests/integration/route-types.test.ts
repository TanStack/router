/**
 * Generated route tree types agree with the routes the real router builds,
 * and `to` and full paths stand for the right routes (SPEC J1.13).
 */
import path from 'node:path'
import { describe, expect } from 'vitest'
import {
  physical,
  rootRoute as virtualRootRoute,
} from '@tanstack/virtual-file-routes'
import { fileRoute, generate, lazyFileRoute, read, rootRoute } from '../app'
import { checkApp } from '../real-router'
import {
  childlessLayoutCase,
  childlessLayouts,
  frameworkCases,
  groupLayout,
  lazyOnlyAnchorLayoutInDirectory,
  lazyOnlyPathlessLayout,
  shapeCases,
} from '../real-router-cases'
import { typeAssertions, typeErrorsOf } from '../type-check'
import { test } from '../test'

describe('route tree types agree with the router', () => {
  test.for(
    [...shapeCases, ...frameworkCases].filter(
      (testCase) => testCase.types !== false,
    ),
  )('$name', (testCase, { appRoot, routeTreeHost }) =>
    checkApp({ appRoot, routeTreeHost }, testCase, { runtime: false }),
  )

  // On main, typed with `fullPath: ''` while the router gives it `/`.
  test('the layout route of a route group directory has the full path of the router in the types', ({
    appRoot,
    routeTreeHost,
  }) => checkApp({ appRoot, routeTreeHost }, groupLayout, { runtime: false }))

  test.for(childlessLayouts)(
    'a pathless layout without child routes yet ($name) next to the index route has the routes of the router in the types',
    (layout, { appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, childlessLayoutCase(layout), {
        runtime: false,
      }),
  )

  test.for([lazyOnlyAnchorLayoutInDirectory, lazyOnlyPathlessLayout])(
    '$name has the routes of the router in the types',
    (testCase, { appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, testCase, { runtime: false }),
  )
})

describe('FileRoutesByTo', () => {
  test('`to` of an index route is the index route, not a route under pathless layouts with the same path', async ({
    appWithRoutes,
  }) => {
    const root = await appWithRoutes([
      'posts/index.tsx',
      '_a.tsx',
      '_a/_b.tsx',
      '_a/_b/posts.tsx',
    ])
    await generate(root)

    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { FileRoutesByTo } from './routeTree.gen'
${typeAssertions}
export type Check = Expect<Equal<FileRoutesByTo['/posts']['id'], '/posts/'>>
`,
      ),
    ).toEqual([])
  })

  test('`to` of a route is the route, not its own pathless layout', async ({
    appWithRoutes,
  }) => {
    const root = await appWithRoutes([
      'foo.tsx',
      'foo/_auth.tsx',
      'foo/_auth/bar.tsx',
    ])
    await generate(root)

    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { FileRoutesByTo } from './routeTree.gen'
${typeAssertions}
export type Check = Expect<Equal<FileRoutesByTo['/foo']['id'], '/foo'>>
`,
      ),
    ).toEqual([])
  })
})

// On main, `root` took the tree's own `RootRouteChildren` name.
describe('the root route children', () => {
  test('a route named `root` with child routes is a child of the root route in the types', async ({
    createApp,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/root.tsx': fileRoute('/root'),
      'src/routes/root.settings.tsx': fileRoute('/root/settings'),
    })
    await generate(root, { routeTreeFileHeader: [] })

    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { routeTree } from './routeTree.gen'
${typeAssertions}
type Children = (typeof routeTree)['children']
export type Check = Expect<Equal<NonNullable<Children>[keyof NonNullable<Children>]['id'], '/root'>>
`,
      ),
    ).toEqual([])
  })
})

describe('routes by full path', () => {
  test('the full path `/` is the index route, not a pathless layout with only a lazy file', async ({
    createApp,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/index.tsx': fileRoute('/'),
      'src/routes/_auth.lazy.tsx': lazyFileRoute('/_auth'),
      'src/routes/_auth/login.tsx': fileRoute('/_auth/login'),
    })
    await generate(root)

    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { RouteByPath } from '@tanstack/router-core'
import type { routeTree } from './routeTree.gen'
${typeAssertions}
export type Check = Expect<Equal<RouteByPath<typeof routeTree, '/'>['id'], '/'>>
`,
      ),
    ).toEqual([])
  })
})

// (The import of the other constructor a route file also uses in a type
// keeps its binding: the generator adds the constructor it wants.)
describe('route files the generator keeps up', () => {
  test('a constructor import also used by `typeof` stays imported', async ({
    createApp,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/about.ts': `import { createRootRoute } from '@tanstack/react-router'

export type Factory = typeof createRootRoute

export const Route = createRootRoute({})
`,
    })
    await generate(root)

    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { Factory } from './routes/about'
import type { routeTree } from './routeTree.gen'
export type Checked = [Factory, typeof routeTree]
`,
      ),
    ).toEqual([])
  })
})

describe('a physical() mount with a path prefix', () => {
  test("the root route of the mounted routes keeps its context type through the host's and its own generation", async ({
    createApp,
  }) => {
    const blogRoot = `import { createRootRouteWithContext } from '@tanstack/react-router'

export const Route = createRootRouteWithContext<{ account: string }>()({})
`
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'blog/src/routes/__root.ts': blogRoot,
      'blog/src/routes/index.ts': fileRoute('/'),
    })
    await generate(root, {
      virtualRouteConfig: virtualRootRoute('__root.tsx', [
        physical('blog', '../../blog/src/routes'),
      ]),
    })
    await generate(path.join(root, 'blog'))

    expect(await read(root, 'blog/src/routes/__root.ts')).toBe(blogRoot)
    expect(
      await typeErrorsOf(
        root,
        'src/checks.ts',
        `import type { Route } from '../blog/src/routes/__root'
${typeAssertions}
export type Check = Expect<Equal<(typeof Route)['types']['routerContext']['account'], string>>
`,
      ),
    ).toEqual([])
  })
})
