/**
 * Route piece files: Vue single-file components named after a route and a
 * component option (`posts.component.vue`, …) become that option of the route,
 * loaded lazily from the file's default export, rendered by the real router.
 * The generator never writes to them.
 */
import { describe, expect } from 'vitest'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { fileRoute, generate, lazyFileRoute, read, rootRoute } from './app'
import { routeIdOf } from './route-id'
import { test } from './test'
import type { Fixtures } from './test'

const sfc = (text: string) => `<script setup lang="ts">
const label = '${text}'
</script>

<template>
  <p>{{ label }}</p>
</template>
`

const textOf = (html: string) =>
  [...html.matchAll(/<p>([^<]*)<\/p>/g)].map((match) => match[1]).join(' ')

const componentOptions = [
  'component',
  'pendingComponent',
  'errorComponent',
  'notFoundComponent',
] as const

/** By route id: route files, full paths and rendered component options; and the pages at `pageUrls`. */
function treeOf(
  withRouteTree: Fixtures['withRouteTree'],
  treeFile: string,
  pageUrls: Array<string> = [],
) {
  return withRouteTree(treeFile, async (tree) => {
    const { router, render, loadedFiles } = tree
    expect(
      loadedFiles().filter((file) => file.endsWith('.vue')),
      'the piece files loaded with the route tree, before any route is loaded',
    ).toEqual([])
    const pieces: Record<string, Record<string, string>> = {}
    for (const route of Object.values(router.routesById)) {
      await router.loadRouteChunk(route)
      pieces[route.id] = {}
      for (const option of componentOptions) {
        if (route.options[option]) {
          pieces[route.id]![option] = textOf(
            await render(route.options[option]),
          )
        }
      }
    }
    const urls = Object.fromEntries(
      Object.values(router.routesById).map((route) => [
        route.id,
        route.fullPath,
      ]),
    )
    const pages: Record<string, string> = {}
    for (const url of pageUrls) {
      pages[url] = textOf(await tree.renderAt(url))
    }
    return { files: tree.routeFiles(), urls, pieces, pages }
  })
}

describe('Vue piece files', () => {
  test('pieces of routes and of the root route are lazy components of their default export, and are left untouched', async ({
    createApp,
    withRouteTree,
  }) => {
    const files = {
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/__root.component.vue': sfc('root'),
      'src/routes/__root.notFoundComponent.vue': sfc('root not found'),
      'src/routes/__root.errorComponent.vue': sfc('root error'),
      'src/routes/__root.pendingComponent.vue': sfc('root pending'),
      'src/routes/index.ts': fileRoute('/', '{}', 'vue'),
      'src/routes/index.component.vue': sfc('index'),
      'src/routes/posts.ts': fileRoute('/posts', '{}', 'vue'),
      'src/routes/posts.pendingComponent.vue': sfc('posts pending'),
      'src/routes/posts.errorComponent.vue': sfc('posts error'),
      'src/routes/posts.notFoundComponent.vue': sfc('posts not found'),
      'src/routes/posts.$postId.ts': fileRoute('/posts/$postId', '{}', 'vue'),
      'src/routes/posts.$postId.component.vue': sfc('post'),
      'src/routes/posts.$postId.errorComponent.vue': sfc('post error'),
      'src/routes/settings.ts': fileRoute('/settings', '{}', 'vue'),
      'src/routes/settings.pendingComponent.vue': sfc('settings pending'),
      'src/routes/about.component.vue': sfc('about'),
    }
    const root = await createApp(files)
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    const { files: routes, pieces } = await treeOf(
      withRouteTree,
      generatedRouteTree,
    )
    expect(routes).toEqual({
      __root__: 'routes/__root.ts',
      '/': 'routes/index.ts',
      '/about': null,
      '/posts': 'routes/posts.ts',
      '/posts/$postId': 'routes/posts.$postId.ts',
      '/settings': 'routes/settings.ts',
    })
    expect(pieces).toEqual({
      __root__: {
        component: 'root',
        notFoundComponent: 'root not found',
        errorComponent: 'root error',
        pendingComponent: 'root pending',
      },
      '/': { component: 'index' },
      '/about': { component: 'about' },
      '/posts': {
        pendingComponent: 'posts pending',
        errorComponent: 'posts error',
        notFoundComponent: 'posts not found',
      },
      '/posts/$postId': { component: 'post', errorComponent: 'post error' },
      '/settings': { pendingComponent: 'settings pending' },
    })
    for (const [file, content] of Object.entries(files)) {
      expect(await read(root, file)).toBe(content)
    }
  })

  test('with disableTypes, pieces of routes and of the root route are lazy components in a JavaScript route tree', async ({
    createApp,
    withRouteTree,
  }) => {
    const root = await createApp({
      'src/routes/__root.js': rootRoute('vue'),
      'src/routes/__root.component.vue': sfc('root'),
      'src/routes/index.js': fileRoute('/', '{}', 'vue'),
      'src/routes/index.component.vue': sfc('index'),
    })
    const { generatedRouteTree } = await generate(root, {
      target: 'vue',
      disableTypes: true,
    })

    expect(generatedRouteTree.endsWith('.js')).toBe(true)
    expect((await treeOf(withRouteTree, generatedRouteTree)).pieces).toEqual({
      __root__: { component: 'root' },
      '/': { component: 'index' },
    })
  })

  test('a component piece of a route with child routes leaves the children under the route', async ({
    createApp,
    withRouteTree,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/posts.ts': fileRoute('/posts', '{}', 'vue'),
      'src/routes/posts.component.vue': sfc('posts'),
      'src/routes/posts.$postId.ts': fileRoute('/posts/$postId', '{}', 'vue'),
      'src/routes/posts.$postId.edit.ts': fileRoute(
        '/posts/$postId/edit',
        '{}',
        'vue',
      ),
    })
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    const { files, pieces } = await treeOf(withRouteTree, generatedRouteTree)
    expect(files).toEqual({
      __root__: 'routes/__root.ts',
      '/posts': 'routes/posts.ts',
      '/posts/$postId': 'routes/posts.$postId.ts',
      '/posts/$postId/edit': 'routes/posts.$postId.edit.ts',
    })
    expect(pieces['/posts']).toEqual({
      component: 'posts',
    })
  })

  test.for<{
    name: string
    files: Record<string, string>
    pieces: Record<string, Record<string, string>>
  }>([
    {
      name: 'a route with a lazy route file next to a route with a component piece both get their lazy parts',
      files: {
        'src/routes/about.ts': fileRoute('/about', '{}', 'vue'),
        'src/routes/about.lazy.ts': `import { h } from 'vue'
import { createLazyFileRoute } from '@tanstack/vue-router'

export const Route = createLazyFileRoute('/about')({
  component: () => h('p', 'about lazy'),
})
`,
        'src/routes/posts.ts': fileRoute('/posts', '{}', 'vue'),
        'src/routes/posts.component.vue': sfc('posts'),
      },
      pieces: {
        __root__: {},
        '/about': { component: 'about lazy' },
        '/posts': { component: 'posts' },
      },
    },
    {
      name: 'pieces of the root route only are lazy components of their default export',
      files: {
        'src/routes/__root.component.vue': sfc('root'),
        'src/routes/index.ts': fileRoute('/', '{}', 'vue'),
      },
      pieces: { __root__: { component: 'root' }, '/': {} },
    },
  ])('$name', async ({ files, pieces }, { createApp, withRouteTree }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      ...files,
    })
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    expect((await treeOf(withRouteTree, generatedRouteTree)).pieces).toEqual(
      pieces,
    )
  })

  test('a component piece of a directory route (route.component.vue) is the component of the route', async ({
    createApp,
    withRouteTree,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/posts/route.ts': fileRoute('/posts', '{}', 'vue'),
      'src/routes/posts/route.component.vue': sfc('posts'),
      'src/routes/posts/index.ts': fileRoute('/posts/', '{}', 'vue'),
    })
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    const { urls, pieces } = await treeOf(withRouteTree, generatedRouteTree)
    expect(urls).toEqual({
      __root__: '/',
      '/posts': '/posts',
      '/posts/': '/posts/',
    })
    expect(pieces['/posts']).toEqual({
      component: 'posts',
    })
  })

  // SPEC J1.17
  test('a .lazy.vue route file is the lazily loaded component of the route', async ({
    createApp,
    withRouteTree,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/about.ts': fileRoute('/about', '{}', 'vue'),
      'src/routes/about.lazy.vue': sfc('about'),
    })
    const { generatedRouteTree } = await generate(root, { target: 'vue' })

    await withRouteTree(generatedRouteTree, async (tree) => {
      expect(tree.loadedFiles()).not.toContain('routes/about.lazy.vue')
      expect(textOf(await tree.renderAt('/about'))).toBe('about')
    })
  })

  // Next to a `.component.vue` piece, a lazy `.vue` file's default export is a lazy route object.
  test.for([
    { lazy: 'about.lazy.vue', component: 'about.component.vue' },
    { lazy: 'about/lazy.vue', component: 'about/component.vue' },
  ])(
    'a lazy route in $lazy next to $component: the piece is the component, the lazy route adds its options',
    async ({ lazy, component }, { createApp, withRouteTree }) => {
      const root = await createApp({
        'src/routes/__root.ts': rootRoute('vue'),
        'src/routes/about.ts': fileRoute('/about', '{}', 'vue'),
        [`src/routes/${lazy}`]: `<script lang="ts">
import { h } from 'vue'
import { createLazyFileRoute } from '@tanstack/vue-router'

export default createLazyFileRoute('/about')({
  pendingComponent: () => h('p', 'about pending'),
})
</script>
`,
        [`src/routes/${component}`]: sfc('about'),
      })
      const { generatedRouteTree } = await generate(root, { target: 'vue' })

      const { pieces, pages } = await treeOf(
        withRouteTree,
        generatedRouteTree,
        ['/about'],
      )
      expect(pieces['/about']).toEqual({
        component: 'about',
        pendingComponent: 'about pending',
      })
      expect(pages['/about']).toBe('about')
    },
  )
})

describe('empty files', () => {
  test.for([
    'posts.component.vue',
    'posts.errorComponent.vue',
    'posts.pendingComponent.vue',
    'posts.notFoundComponent.vue',
    'posts.loader.ts',
  ])(
    'an empty piece file %s is left empty and unused, and the routes still generate',
    async (file, { createApp, withRouteTree }) => {
      const root = await createApp({
        'src/routes/__root.ts': rootRoute('vue'),
        'src/routes/posts.ts': fileRoute('/posts', '{}', 'vue'),
        [`src/routes/${file}`]: '',
      })
      const { generatedRouteTree } = await generate(root, { target: 'vue' })

      expect(await read(root, `src/routes/${file}`)).toBe('')
      const { files } = await treeOf(withRouteTree, generatedRouteTree, [
        '/posts',
      ])
      expect(files).toEqual({
        __root__: 'routes/__root.ts',
        '/posts': 'routes/posts.ts',
      })
    },
  )

  test('an empty .lazy.vue route file is not filled with TypeScript route code', async ({
    createApp,
    evaluateModule,
  }) => {
    const root = await createApp({
      'src/routes/__root.ts': rootRoute('vue'),
      'src/routes/about.ts': fileRoute('/about', '{}', 'vue'),
      'src/routes/about.lazy.vue': '',
    })
    await generate(root, { target: 'vue' })

    const content = await read(root, 'src/routes/about.lazy.vue')
    // Empty, or a single-file component that renders
    if (content !== '') {
      const { exports } = await evaluateModule(content, 'about.lazy.vue')
      await renderToString(createSSRApp(exports.default))
    }
  })

  test('an empty pathless layout file is scaffolded and added to the route tree', async ({
    createApp,
    routesOf,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/_auth.tsx': '',
    })
    const { generatedRouteTree } = await generate(root)

    expect(await routeIdOf(await read(root, 'src/routes/_auth.tsx'))).toBe(
      '/_auth',
    )
    expect(await routesOf(generatedRouteTree)).toEqual({
      __root__: 'routes/__root.tsx',
      '/_auth': 'routes/_auth.tsx',
    })
  })
})

// Only one of them can be the route's: the other's edits would never show.
// (next to a `.component.vue` piece, a lazy `.vue` file is the route's lazy
// route, as a `lazy.ts` file is)
test.for<{
  files: ReadonlyArray<string>
  besides: ReadonlyArray<string>
  target: 'react' | 'vue'
}>([
  { files: ['a.lazy.tsx', 'a/lazy.tsx'], besides: [], target: 'react' },
  { files: ['a.component.vue', 'a/component.vue'], besides: [], target: 'vue' },
  {
    files: ['a.lazy.vue', 'a/lazy.ts'],
    besides: ['a.component.vue'],
    target: 'vue',
  },
])(
  'two files supplying one piece of a route ($files) get a warning naming both',
  async ({ files, besides, target }, { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(target),
      'src/routes/a.tsx': fileRoute('/a', '{}', target),
      ...Object.fromEntries(
        [...files, ...besides].map((file) => [
          `src/routes/${file}`,
          file.endsWith('.vue') ? sfc(file) : lazyFileRoute('/a', '{}', target),
        ]),
      ),
    })
    const { diagnostics } = await captureDiagnostics(() =>
      generate(root, { target, disableLogging: false }),
    )
    const warnings = findDiagnostics(diagnostics, { severity: 'warning' })
    expect(
      warnings.filter((warning) =>
        files.every((file) => warning.text.includes(file)),
      ),
    ).toHaveLength(1)
  },
)
