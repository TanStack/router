/**
 * The URLs routes get from their file names and virtual route configs:
 * escaped underscores (`[_]`), literal underscores in virtual paths, route
 * groups, pathless layouts, and token and param validation, read from the
 * evaluated route tree.
 */
import path from 'node:path'
import { describe, expect } from 'vitest'
import {
  captureThrow,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  index,
  layout,
  physical,
  rootRoute as virtualRootRoute,
  route as virtualRoute,
} from '@tanstack/virtual-file-routes'
import { fileRoute, generate, read, rootRoute } from './app'
import { checkApp, page } from './real-router'
import {
  childlessLayoutCase,
  childlessLayouts,
  lazyOnlyAnchorLayoutInDirectory,
  rootPage,
} from './real-router-cases'
import { test } from './test'
import type { Fixtures } from './test'
import type { Config } from '../src'

/** The full path of each route of the tree at `treeFile`, by its file. */
function pathByFile(
  withRouteTree: Fixtures['withRouteTree'],
  treeFile: string,
) {
  return withRouteTree(treeFile, ({ router, fileOf }) =>
    Object.fromEntries(
      Object.values(router.routesById).map((route) => [
        fileOf(route.id),
        route.fullPath,
      ]),
    ),
  )
}

describe('underscores', () => {
  test.for<{
    name: string
    files: Array<string>
    config?: Partial<Config>
    urls: Record<string, string>
  }>([
    {
      name: 'an escaped leading underscore after the first segment of a flat route file name stays in the URL',
      files: ['foo.[_]bar.tsx', 'posts.tsx', 'posts.a.[_]b.tsx'],
      urls: {
        '/foo/_bar': '/foo/_bar',
        '/posts': '/posts',
        '/posts/a/_b': '/posts/a/_b',
      },
    },
    {
      name: 'a virtual route path with an underscore after its first segment keeps it in the URL',
      files: ['foobar.tsx', 'deep.tsx', 'sub/index.tsx'],
      config: {
        virtualRouteConfig: virtualRootRoute('__root.tsx', [
          virtualRoute('/foo/_bar', 'foobar.tsx'),
          virtualRoute('/x/y/_z', 'deep.tsx'),
          physical('/api/_v1', 'sub'),
        ]),
      },
      urls: {
        '/foo/_bar': '/foo/_bar',
        '/x/y/_z': '/x/y/_z',
        '/api/_v1/': '/api/_v1/',
      },
    },
    {
      name: 'a pathless layout under a route with an escaped leading underscore adds no path segment',
      files: ['[_]api.tsx', '[_]api/_auth.tsx', '[_]api/_auth/users.tsx'],
      urls: {
        '/_api': '/_api',
        '/_api/_auth': '/_api',
        '/_api/_auth/users': '/_api/users',
      },
    },
  ])('$name', async ({ files, config, urls }, { appWithRoutes, urlsOf }) => {
    const root = await appWithRoutes(files)
    const { generatedRouteTree } = await generate(root, config)

    expect(await urlsOf(generatedRouteTree)).toEqual({ __root__: '/', ...urls })
  })

  test.for<{
    name: string
    files: Array<string>
    config?: Partial<Config>
    paths: Record<string, string>
  }>([
    {
      name: 'escaped underscores in a physical directory mounted under a virtual route with a literal underscore stay in the URLs',
      files: [
        'foo.tsx',
        'phys/[_]hello.tsx',
        'phys/blog[_].tsx',
        'phys/[_]q/w.tsx',
        'phys/index.tsx',
      ],
      config: {
        virtualRouteConfig: virtualRootRoute('__root.tsx', [
          virtualRoute('/_foo', 'foo.tsx', [physical('/_p', 'phys')]),
        ]),
      },
      paths: {
        'routes/foo.tsx': '/_foo',
        'routes/phys/[_]hello.tsx': '/_foo/_p/_hello',
        'routes/phys/blog[_].tsx': '/_foo/_p/blog_',
        'routes/phys/[_]q/w.tsx': '/_foo/_p/_q/w',
        'routes/phys/index.tsx': '/_foo/_p/',
      },
    },
    {
      name: 'virtual layouts and an index under a virtual route with a literal underscore',
      files: ['foo.tsx', 'lay.tsx', 'inner.tsx', 'fooindex.tsx'],
      config: {
        virtualRouteConfig: virtualRootRoute('__root.tsx', [
          virtualRoute('/_foo', 'foo.tsx', [
            layout('lay', 'lay.tsx', [virtualRoute('/inner', 'inner.tsx')]),
            index('fooindex.tsx'),
          ]),
        ]),
      },
      paths: {
        'routes/foo.tsx': '/_foo',
        'routes/lay.tsx': '/_foo',
        'routes/inner.tsx': '/_foo/inner',
        'routes/fooindex.tsx': '/_foo/',
      },
    },
    {
      name: 'escaped and trailing underscores under pathless layouts keep or drop their underscores as escaped',
      files: [
        '_layout.tsx',
        '_layout/[_][_]foo.tsx',
        '_layout/bar_/index.tsx',
        '_layout/[_]baz[_]/index.tsx',
        '[_]a/bar[_]/[_baz_]/index.tsx',
        '[_]auth/_admin.tsx',
        '[_]auth/_admin/dashboard.tsx',
      ],
      paths: {
        'routes/_layout.tsx': '/',
        'routes/_layout/[_][_]foo.tsx': '/__foo',
        'routes/_layout/bar_/index.tsx': '/bar/',
        'routes/_layout/[_]baz[_]/index.tsx': '/_baz_/',
        'routes/[_]a/bar[_]/[_baz_]/index.tsx': '/_a/bar_/_baz_/',
        'routes/[_]auth/_admin.tsx': '/_auth',
        'routes/[_]auth/_admin/dashboard.tsx': '/_auth/dashboard',
      },
    },
  ])(
    '$name',
    async ({ files, config, paths }, { appWithRoutes, withRouteTree }) => {
      const root = await appWithRoutes(files)
      const { generatedRouteTree } = await generate(root, config)

      expect(await pathByFile(withRouteTree, generatedRouteTree)).toEqual({
        'routes/__root.tsx': '/',
        ...paths,
      })
    },
  )
})

describe('virtual route paths', () => {
  test('virtual route paths and physical mount prefixes without a leading slash get the same URLs', async ({
    appWithRoutes,
    routesOf,
    urlsOf,
  }) => {
    const root = await appWithRoutes(['x.tsx', 'dir/index.tsx'])
    const { generatedRouteTree } = await generate(root, {
      virtualRouteConfig: virtualRootRoute('__root.tsx', [
        virtualRoute('docs/intro', 'x.tsx'),
        physical('api/v1', 'dir'),
      ]),
    })

    expect(await routesOf(generatedRouteTree)).toEqual({
      __root__: 'routes/__root.tsx',
      '/docs/intro': 'routes/x.tsx',
      '/api/v1/': 'routes/dir/index.tsx',
    })
    expect(await urlsOf(generatedRouteTree)).toEqual({
      __root__: '/',
      '/docs/intro': '/docs/intro',
      '/api/v1/': '/api/v1/',
    })
  })

  test('dots and bracket escapes in virtual route paths are literal characters of the URL', async ({
    appWithRoutes,
    withRouteTree,
  }) => {
    const root = await appWithRoutes(['a.tsx', 'b.tsx'])
    const { generatedRouteTree } = await generate(root, {
      virtualRouteConfig: virtualRootRoute('__root.tsx', [
        virtualRoute('/files.json', 'a.tsx'),
        virtualRoute('/pathless[.]layout', 'b.tsx'),
      ]),
    })

    expect(await pathByFile(withRouteTree, generatedRouteTree)).toEqual({
      'routes/__root.tsx': '/',
      'routes/a.tsx': '/files.json',
      'routes/b.tsx': '/pathless.layout',
    })
  })

  test('virtual route files given with Windows path separators are imported', async ({
    appWithRoutes,
    routesOf,
  }) => {
    const root = await appWithRoutes(['docs/intro.tsx', 'docs/index.tsx'])
    const { generatedRouteTree } = await generate(root, {
      virtualRouteConfig: virtualRootRoute('__root.tsx', [
        virtualRoute('/intro', 'docs\\intro.tsx'),
        index('docs\\index.tsx'),
      ]),
    })

    expect(await routesOf(generatedRouteTree)).toEqual({
      __root__: 'routes/__root.tsx',
      '/intro': 'routes/docs/intro.tsx',
      '/': 'routes/docs/index.tsx',
    })
  })
})

describe('layouts and groups', () => {
  test('a route group layout adds no path segment', async ({
    appWithRoutes,
    urlsOf,
  }) => {
    const root = await appWithRoutes([
      '(auth)/route.tsx',
      '(auth)/login.tsx',
      'shop.tsx',
      'shop/(account)/route.tsx',
      'shop/(account)/orders.tsx',
    ])
    const { generatedRouteTree } = await generate(root)

    expect(await urlsOf(generatedRouteTree)).toEqual({
      __root__: '/',
      '/(auth)': '/',
      '/(auth)/login': '/login',
      '/shop': '/shop',
      '/shop/(account)': '/shop',
      '/shop/(account)/orders': '/shop/orders',
    })
  })

  // main: "Conflicting configuration paths" for `/` (SPEC J1.15)
  test.for(childlessLayouts)(
    'a pathless layout without child routes yet ($name) next to the index route is added to the route tree',
    { timeout: 60_000 },
    (layout, { appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, childlessLayoutCase(layout), {
        types: false,
      }),
  )

  // SPEC J1.14
  test(
    'a pathless layout under a route with only a lazy route file nests under that route',
    ({ appRoot, routeTreeHost }) =>
      checkApp(
        { appRoot, routeTreeHost },
        {
          name: 'a pathless layout under a lazy-only route',
          files: {
            'src/routes/__root.tsx': rootPage,
            'src/routes/posts.lazy.tsx': page(
              'react',
              'createLazyFileRoute',
              'posts',
              true,
            ),
            'src/routes/posts/_layout.tsx': page(
              'react',
              'createFileRoute',
              'layout',
              true,
            ),
            'src/routes/posts/_layout/child.tsx': page(
              'react',
              'createFileRoute',
              'child',
            ),
          },
          expected: {
            __root__: ['/', null],
            '/posts': ['/posts', '__root__'],
            '/posts/_layout': ['/posts', '/posts'],
            '/posts/_layout/child': ['/posts/child', '/posts/_layout'],
          },
          visits: { '/posts/child': '/posts/_layout/child' },
          pages: { '/posts/child': ['root', 'posts', 'layout', 'child'] },
        },
        { types: false },
      ),
    60_000,
  )

  // main: the layout nests under the next real ancestor (SPEC J1.14)
  test(
    'a pathless layout in a directory under a route with only a lazy route file nests under that route',
    ({ appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, lazyOnlyAnchorLayoutInDirectory, {
        types: false,
      }),
    60_000,
  )

  test('a pathless layout with only a Vue component piece in a route group has no path', async ({
    createApp,
    matchesOf,
    urlsOf,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/(group)/_layout.component.vue': `<template><slot /></template>\n`,
      'src/routes/(group)/_layout/inner.ts': fileRoute(
        '/(group)/_layout/inner',
        '{}',
        'vue',
      ),
    })
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    expect(await urlsOf(generatedRouteTree)).toEqual({
      __root__: '/',
      '/(group)/_layout': '/',
      '/(group)/_layout/inner': '/inner',
    })
    expect(await matchesOf(generatedRouteTree, '/')).not.toContain(
      '/(group)/_layout',
    )
  })

  // main: the Vue piece-only layout loses `/foo`
  test.for<{
    name: string
    target: 'react' | 'vue'
    files: Record<string, string>
    child: string
  }>([
    {
      name: 'a route file',
      target: 'react',
      files: {
        'src/routes/__root.tsx': rootRoute(),
        'src/routes/foo/_auth.tsx': fileRoute('/foo/_auth'),
        'src/routes/foo/_auth/bar.tsx': fileRoute('/foo/_auth/bar'),
      },
      child: '/foo/_auth/bar',
    },
    {
      name: 'a Vue component piece',
      target: 'vue',
      files: {
        'src/routes/__root.ts': rootRoute('vue'),
        'src/routes/foo/_layout.component.vue': `<template><slot /></template>\n`,
        'src/routes/foo/_layout/bar.ts': fileRoute(
          '/foo/_layout/bar',
          '{}',
          'vue',
        ),
      },
      child: '/foo/_layout/bar',
    },
  ])(
    'a pathless layout with only $name under a path keeps the path in the URLs of its children',
    async ({ target, files, child }, { createApp, urlsOf }) => {
      const root = await createApp(files)
      const { generatedRouteTree } = await generate(root, { target })

      expect((await urlsOf(generatedRouteTree))[child]).toBe('/foo/bar')
    },
  )

  test('two sections with grandchildren give a valid route tree without formatting', async ({
    appWithRoutes,
    urlsOf,
  }) => {
    const root = await appWithRoutes([
      'a.tsx',
      'a.b.tsx',
      'a.b.c.tsx',
      'd.tsx',
      'd.e.tsx',
      'd.e.f.tsx',
    ])
    const { generatedRouteTree } = await generate(root, {
      enableRouteTreeFormatting: false,
    })

    expect(await urlsOf(generatedRouteTree)).toEqual({
      __root__: '/',
      '/a': '/a',
      '/a/b': '/a/b',
      '/a/b/c': '/a/b/c',
      '/d': '/d',
      '/d/e': '/d/e',
      '/d/e/f': '/d/e/f',
    })
  })
})

describe('the root route', () => {
  test('a __root directory next to the root route file keeps __root.tsx the root route', async ({
    appWithRoutes,
    routesOf,
  }) => {
    const root = await appWithRoutes(['__root/route.tsx', 'about.tsx'])
    const { generatedRouteTree } = await generate(root)

    expect((await routesOf(generatedRouteTree)).__root__).toBe(
      'routes/__root.tsx',
    )
  })

  // main: rewrites or scaffolds these files
  test.for([
    {
      name: 'a __root/route.tsx file',
      file: '__root/route.tsx',
      content: fileRoute('/wrong'),
    },
    {
      name: 'an empty __root/route.tsx file',
      file: '__root/route.tsx',
      content: '',
    },
    {
      name: 'an empty __root.lazy.tsx file',
      file: '__root.lazy.tsx',
      content: '',
    },
  ])(
    'the generator leaves $name alone: it is not part of the route tree',
    async ({ file, content }, { createApp, routesOf }) => {
      const root = await createApp({
        'src/routes/__root.tsx': rootRoute(),
        'src/routes/about.tsx': fileRoute('/about'),
        [`src/routes/${file}`]: content,
      })
      const { generatedRouteTree } = await generate(root)

      expect(Object.values(await routesOf(generatedRouteTree))).not.toContain(
        `routes/${file}`,
      )
      expect(await read(root, `src/routes/${file}`)).toBe(content)
    },
  )
})

describe('conflicting routes', () => {
  // SPEC J1.7, §5.7
  test.for<{
    name: string
    files: Array<string>
    config?: Partial<Config>
    named: Array<string>
  }>([
    {
      name: 'routes with the same URL fail the generator with an error naming both files',
      files: ['index.tsx', '_auth/index.tsx'],
      named: ['index.tsx', '_auth/index.tsx'],
    },
    ...['(group)/foo.tsx', 'foo_.tsx'].map((file) => ({
      name: `a pathless layout without child routes yet that adds a path conflicts with ${file} at the same URL, naming both files`,
      files: ['foo/_layout.tsx', file],
      named: ['foo/_layout.tsx', file],
    })),
    {
      name: 'a route of a directory merged at the current level with the path of a virtual route fails the generator with an error naming both files',
      files: ['about.tsx', 'features/about.tsx'],
      config: {
        virtualRouteConfig: virtualRootRoute('__root.tsx', [
          virtualRoute('/about', 'about.tsx'),
          physical('', 'features'),
        ]),
      },
      named: ['about.tsx', 'features/about.tsx'],
    },
    // main: no error; the router throws "Duplicate routes" at startup
    ...[
      { child: 'an index route', file: 'posts/index.tsx' },
      { child: 'a param route', file: 'posts/$id.tsx' },
    ].map(({ child, file }) => ({
      name: `a route file and a layout route file of one route with ${child} under it fail the generator with an error naming both files`,
      files: ['posts.tsx', 'posts/route.tsx', file],
      named: ['posts.tsx', 'posts/route.tsx'],
    })),
  ])('$name', async ({ files, config, named }, { appWithRoutes }) => {
    const root = await appWithRoutes(files)

    const error = await captureThrow(() => generate(root, config))
    for (const file of named) {
      expectDiagnostic(error, {
        severity: 'error',
        file: `src/routes/${file}`,
        root,
      })
    }
  })

  test.for([
    { name: 'a directory only', mount: physical('features') },
    { name: 'an empty path prefix', mount: physical('', 'features') },
  ])(
    'a physical directory mounted with $name merges its routes at the current level',
    async ({ mount }, { appWithRoutes, withRouteTree }) => {
      const root = await appWithRoutes([
        'about.tsx',
        'features/index.tsx',
        'features/contact.tsx',
      ])
      const { generatedRouteTree } = await generate(root, {
        virtualRouteConfig: virtualRootRoute('__root.tsx', [
          virtualRoute('/about', 'about.tsx'),
          mount,
        ]),
      })

      expect(await pathByFile(withRouteTree, generatedRouteTree)).toEqual({
        'routes/__root.tsx': '/',
        'routes/about.tsx': '/about',
        'routes/features/index.tsx': '/',
        'routes/features/contact.tsx': '/contact',
      })
    },
  )

  test.for([
    {
      name: "physical('', '.')",
      root: '__root.tsx',
      mount: physical('', '.'),
      files: ['index.tsx', 'posts/route.tsx', 'posts/index.tsx'],
    },
    {
      name: "physical('.')",
      root: '__root.tsx',
      mount: physical('.'),
      files: ['index.tsx', 'posts/route.tsx', 'posts/index.tsx'],
    },
    {
      name: "physical('', 'app') of the root file's directory",
      root: 'app/__root.tsx',
      mount: physical('', 'app'),
      files: ['app/index.tsx', 'app/posts/route.tsx', 'app/posts/index.tsx'],
    },
  ])(
    'the root route file in a directory mounted by $name stays the root route only',
    async ({ root: rootFile, mount, files }, { createApp, withRouteTree }) => {
      const routeFiles: Record<string, string> = {
        [`src/routes/${rootFile}`]: rootRoute(),
      }
      for (const file of files) {
        routeFiles[`src/routes/${file}`] = fileRoute('/wrong')
      }
      const root = await createApp(routeFiles)
      const { generatedRouteTree } = await generate(root, {
        virtualRouteConfig: virtualRootRoute(rootFile, [mount]),
      })

      const dir = path.posix.dirname(rootFile)
      const prefix = dir === '.' ? '' : `${dir}/`
      expect(await pathByFile(withRouteTree, generatedRouteTree)).toEqual({
        [`routes/${rootFile}`]: '/',
        [`routes/${prefix}index.tsx`]: '/',
        [`routes/${prefix}posts/route.tsx`]: '/posts',
        [`routes/${prefix}posts/index.tsx`]: '/posts/',
      })
      expect(await read(root, `src/routes/${rootFile}`)).toBe(rootRoute())
    },
  )

  test.for<{
    name: string
    files: Record<string, string>
    config?: Config['virtualRouteConfig']
    named: Array<string>
  }>([
    // main: a broken tree or a bare ENOENT
    {
      name: 'a route file used for two routes by two route() entries fails the generator with an error naming it',
      files: { 'x.tsx': fileRoute('/a') },
      config: virtualRootRoute('__root.tsx', [
        virtualRoute('/a', 'x.tsx'),
        virtualRoute('/b', 'x.tsx'),
      ]),
      named: ['x.tsx'],
    },
    {
      name: 'a route file used for two routes by two physical() mounts of one directory fails the generator with an error naming it',
      files: { 'sub/users.tsx': fileRoute('/a/users') },
      config: virtualRootRoute('__root.tsx', [
        physical('/a', 'sub'),
        physical('/b', 'sub'),
      ]),
      named: ['sub/users.tsx'],
    },
    // main: both imported as `./routes/x`
    {
      name: 'two routes of a virtual route config on files with one name and two extensions fail the generator with an error naming both files',
      files: { 'x.ts': fileRoute('/a'), 'x.tsx': fileRoute('/b') },
      config: virtualRootRoute('__root.tsx', [
        virtualRoute('/a', 'x.ts'),
        virtualRoute('/b', 'x.tsx'),
      ]),
      named: ['x.ts', 'x.tsx'],
    },
    {
      name: 'a route file a __virtual.ts subtree config uses while the directory scan also routes it fails the generator with an error naming it',
      files: {
        'x.tsx': fileRoute('/x'),
        'sub/__virtual.ts': `import { route } from '@tanstack/virtual-file-routes'

export default [route('/y', '../x.tsx')]
`,
      },
      named: ['x.tsx'],
    },
  ])('$name', async ({ files, config, named }, { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      ...Object.fromEntries(
        Object.entries(files).map(([file, text]) => [
          `src/routes/${file}`,
          text,
        ]),
      ),
    })

    const error = await captureThrow(() =>
      generate(root, { virtualRouteConfig: config }),
    )
    for (const file of named) {
      expectDiagnostic(error, {
        severity: 'error',
        file: `src/routes/${file}`,
        root,
      })
    }
  })

  // (the route tree imports a Vue component with its `.vue` extension: a
  // TypeScript route file of the same name is another module)
  test('a Vue component and a TypeScript route file of one name used for two routes get their own routes', async ({
    createApp,
    urlsOf,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/item.ts': fileRoute('/item', '{}', 'vue'),
      'src/routes/item.component.vue': `<template><p>item</p></template>\n`,
      'src/routes/item.component.ts': fileRoute('/alternate', '{}', 'vue'),
    })
    const { generatedRouteTree } = await generate(root, {
      target: 'vue',
      routeFileIgnorePattern: 'item\\.component\\.ts$',
      virtualRouteConfig: virtualRootRoute('__root.ts', [
        physical('', '.'),
        virtualRoute('/alternate', 'item.component.ts'),
      ]),
    })

    expect(await urlsOf(generatedRouteTree)).toEqual({
      __root__: '/',
      '/item': '/item',
      '/alternate': '/alternate',
    })
  })
})

describe('route names', () => {
  test('routes whose names differ only by a leading @ get their own routes', async ({
    appWithRoutes,
    routesOf,
  }) => {
    const root = await appWithRoutes(['@me.tsx', 'me.tsx'])
    const { generatedRouteTree } = await generate(root)

    expect(await routesOf(generatedRouteTree)).toEqual({
      __root__: 'routes/__root.tsx',
      '/@me': 'routes/@me.tsx',
      '/me': 'routes/me.tsx',
    })
  })

  test.for([
    { name: 'a space', url: '/about us' },
    // main: the tree does not parse (unescaped quote)
    { name: 'an apostrophe', url: "/what's-new" },
  ])(
    'a route file name with $name gets a route with it in its URL',
    async ({ url }, { appWithRoutes, urlsOf }) => {
      const root = await appWithRoutes([`${url.slice(1)}.tsx`])
      const { generatedRouteTree } = await generate(root)

      expect(await urlsOf(generatedRouteTree)).toEqual({
        __root__: '/',
        [url]: url,
      })
    },
  )

  // main: one variable declared twice
  test.for([
    { files: ['about-us.tsx', 'aboutUs.tsx'], ids: ['/about-us', '/aboutUs'] },
    {
      files: ['blog.tsx', 'blog/_layout.tsx', 'blog/layout.tsx'],
      ids: ['/blog', '/blog/_layout', '/blog/layout'],
    },
    {
      files: ['users.tsx', 'users/$id.tsx', 'users/id.tsx'],
      ids: ['/users', '/users/$id', '/users/id'],
    },
    { files: ['a b.tsx', 'ab.tsx'], ids: ['/a b', '/ab'] },
  ])(
    'routes $ids get their own routes',
    async ({ files, ids }, { appWithRoutes, routesOf }) => {
      const root = await appWithRoutes(files)
      const { generatedRouteTree } = await generate(root)

      expect(Object.keys(await routesOf(generatedRouteTree)).sort()).toEqual(
        ['__root__', ...ids].sort(),
      )
    },
  )
})

describe('token options', () => {
  test.for([
    {
      name: 'a JSON regex with the g flag',
      routeToken: { regex: 'layout', flags: 'g' },
    },
    { name: 'a RegExp with the g flag', routeToken: /layout/g },
  ] satisfies Array<Partial<Config> & { name: string }>)(
    'a routeToken that is $name matches every layout file',
    async ({ name: _name, ...config }, { appWithRoutes, routesOf }) => {
      const files = ['a', 'b', 'c', 'd'].flatMap((dir) => [
        `${dir}/layout.tsx`,
        `${dir}/x.tsx`,
      ])
      const root = await appWithRoutes(files)
      const { generatedRouteTree } = await generate(root, config)

      expect(await routesOf(generatedRouteTree)).toEqual({
        __root__: 'routes/__root.tsx',
        ...Object.fromEntries(
          ['a', 'b', 'c', 'd'].flatMap((dir) => [
            [`/${dir}`, `routes/${dir}/layout.tsx`],
            [`/${dir}/x`, `routes/${dir}/x.tsx`],
          ]),
        ),
      })
    },
  )

  test('an indexToken that is a JSON regex with the g flag matches every index file', async ({
    appWithRoutes,
    routesOf,
  }) => {
    const root = await appWithRoutes(['a/home.tsx', 'b/home.tsx', 'c/home.tsx'])
    const { generatedRouteTree } = await generate(root, {
      indexToken: { regex: 'home', flags: 'g' },
    })

    expect(await routesOf(generatedRouteTree)).toEqual({
      __root__: 'routes/__root.tsx',
      '/a/': 'routes/a/home.tsx',
      '/b/': 'routes/b/home.tsx',
      '/c/': 'routes/c/home.tsx',
    })
  })

  test.for([
    {
      name: 'a JSON regex with the i flag',
      indexToken: { regex: 'home', flags: 'i' },
    },
    { name: 'a RegExp with the i flag', indexToken: /home/i },
  ] satisfies Array<Partial<Config> & { name: string }>)(
    'an indexToken that is $name matches index files whatever their case',
    async ({ name: _name, ...config }, { appWithRoutes, routesOf }) => {
      const root = await appWithRoutes(['a/Home.tsx', 'b/HOME.tsx'])
      const { generatedRouteTree } = await generate(root, config)

      expect(await routesOf(generatedRouteTree)).toEqual({
        __root__: 'routes/__root.tsx',
        '/a/': 'routes/a/Home.tsx',
        '/b/': 'routes/b/HOME.tsx',
      })
    },
  )
})
