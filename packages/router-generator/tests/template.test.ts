/**
 * Scaffolds of new, empty route files (SPEC J1.3): each becomes a route of its
 * target that renders through the real router, following `quoteStyle` and
 * `semicolons`.
 */
import { describe, expect } from 'vitest'
import { generate, read } from './app'
import { codeStyle, routeCallOf, routeCallSpansOf } from './route-id'
import { test } from './test'

const textOf = (html: string) =>
  html
    .replace(/<!--.*?-->/gs, '')
    .replace(/<[^>]*>/g, '')
    .trim()

describe.each(['react', 'solid', 'vue'] as const)(
  'scaffolded %s routes',
  (target) => {
    test('empty root, route and lazy route files become routes whose components render', async ({
      createApp,
      withRouteTree,
    }) => {
      const root = await createApp({
        'src/routes/__root.tsx': '',
        'src/routes/posts.tsx': '',
        'src/routes/about.lazy.tsx': '',
        'src/routes/{-$locale}/contact.tsx': '',
        'src/routes/{-$locale}/help.lazy.tsx': '',
      })
      const { generatedRouteTree } = await generate(root, { target })

      const scaffolded = async (file: string) =>
        routeCallOf(await read(root, `src/routes/${file}`))
      const pages = {
        '/posts': ['posts.tsx', '/posts', 'createFileRoute'],
        '/about': ['about.lazy.tsx', '/about', 'createLazyFileRoute'],
        '/fr/contact': [
          '{-$locale}/contact.tsx',
          '/{-$locale}/contact',
          'createFileRoute',
        ],
        '/help': [
          '{-$locale}/help.lazy.tsx',
          '/{-$locale}/help',
          'createLazyFileRoute',
        ],
      } as const
      for (const [file, id, constructor] of Object.values(pages)) {
        expect(await scaffolded(file)).toEqual({ constructor, id })
      }
      await withRouteTree(generatedRouteTree, async (tree) => {
        expect(tree.routeFiles()).toEqual({
          __root__: 'routes/__root.tsx',
          '/posts': 'routes/posts.tsx',
          '/about': null,
          '/{-$locale}/contact': 'routes/{-$locale}/contact.tsx',
          '/{-$locale}/help': null,
        })
        const rootModule = await tree.import(`${root}/src/routes/__root.tsx`)
        expect(rootModule.Route).toBe(tree.router.routeTree)
        expect(rootModule.Route.isRoot).toBe(true)
        for (const [url, [, id]] of Object.entries(pages)) {
          const route = tree.router.routesById[id]!
          await tree.router.loadRouteChunk(route)
          const page = textOf(await tree.render(route.options.component))
          expect(page, id).not.toBe('')
          expect(textOf(await tree.renderAt(url)), url).toContain(page)
        }
      })
    }, 30_000)

    test('an empty route file whose name holds a character JSX text cannot hold becomes a route that renders its path', async ({
      createApp,
      withRouteTree,
    }) => {
      const root = await createApp({
        'src/routes/__root.tsx': '',
        'src/routes/a}b.tsx': '',
      })
      const { generatedRouteTree } = await generate(root, { target })
      await withRouteTree(generatedRouteTree, async (tree) => {
        const route = tree.router.routesById['/a}b']!
        await tree.router.loadRouteChunk(route)
        expect(textOf(await tree.render(route.options.component))).toContain(
          '/a}b',
        )
      })
    }, 30_000)

    // The route id argument's quote is free (SPEC J1.2).
    test.for([
      { quoteStyle: 'single', semicolons: false },
      { quoteStyle: 'double', semicolons: true },
    ] as const)(
      'scaffolded files follow quoteStyle $quoteStyle and semicolons $semicolons',
      async ({ quoteStyle, semicolons }, { createApp }) => {
        const files = ['__root.tsx', 'posts.tsx', 'about.lazy.tsx']
        const root = await createApp(
          Object.fromEntries(files.map((file) => [`src/routes/${file}`, ''])),
        )
        await generate(root, { target, quoteStyle, semicolons })

        for (const file of files) {
          const code = await read(root, `src/routes/${file}`)
          const style = codeStyle(code, 'route.tsx', routeCallSpansOf(code).id)
          expect(style.quotes, file).toEqual([
            quoteStyle === 'single' ? "'" : '"',
          ])
          expect(style.statements).toBeGreaterThan(0)
          expect(style.withSemicolon).toBe(semicolons ? style.statements : 0)
        }
      },
    )
  },
)
