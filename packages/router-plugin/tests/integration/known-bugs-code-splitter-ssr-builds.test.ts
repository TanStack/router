// Code-splitter bugs main had, fixed, in real builds (oracle/KNOWN-BUGS.md).
import { describe, expect, test } from 'vitest'
import {
  build,
  buildAndRun,
  buildWithRsbuild,
  head,
  routeApp,
  ssrRenderEntry,
} from '../build-harness'
import { loadRoute } from '../route-app'

describe('module state shared with split chunks', () => {
  // main: the module that reassigns the `let` imports it ("Cannot assign to import")
  test.each([
    {
      name: 'the loader reassigns',
      route: `${head}let count = 0
export const Route = createFileRoute('/')({
  loader: () => { count++; return count },
  component: () => <p>{count}</p>,
})`,
      script: `const loaded = [await entry.Route.options.loader({}), await entry.Route.options.loader({})]
return [...loaded, await entry.render(entry.Route.options.component)]`,
      expected: [1, 2, '<p>2</p>'],
    },
    {
      name: 'the split component reassigns (exported)',
      route: `${head}export let count = 0
function Page() {
  count++
  return <p>{count}</p>
}
export const Route = createFileRoute('/')({ component: Page })`,
      script: `const component = entry.Route.options.component
return [await entry.render(component), await entry.render(component), entry.count]`,
      expected: ['<p>1</p>', '<p>2</p>', 2],
      files: {
        'entry.ts': ssrRenderEntry.replace(
          "export { Route } from './routes/index'",
          "export { Route, count } from './routes/index'",
        ),
      },
    },
  ])(
    'a let $name stays writable and the split component reads its value',
    async ({ route, script, expected, files }) => {
      expect(await buildAndRun(route, script, { files })).toEqual(expected)
    },
  )
})

describe('split route options', () => {
  // Loads `/` with a real router and returns each match's loader data.
  const routerEntry = `import { createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export async function load() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return router.state.matches.map((match) => match.loaderData ?? null)
}`

  function loadWithSplitLoader(
    loader: string,
    declarations = '',
    files: Record<string, string> = {},
  ) {
    return buildAndRun(
      `${head}${declarations}export const Route = createFileRoute('/')({
  loader: ${loader},
  component: () => <p>index</p>,
})`,
      `return await entry.load()`,
      {
        files: { 'entry.ts': routerEntry, ...files },
        groupings: [['loader'], ['component']],
      },
    )
  }

  test('a split loader given as an imported function loads route data', async () => {
    expect(
      await loadWithSplitLoader(
        'fetchData',
        `import { fetchData } from '../data'\n`,
        {
          'data.ts': `export async function fetchData() {\n  return 'loaded'\n}\n`,
        },
      ),
    ).toEqual([null, 'loaded'])
  })

  // main: "Unexpected splitNode type ☝️: ObjectExpression"
  test.each([
    { name: 'an arrow handler', loader: `{ handler: () => 'loaded' }` },
    { name: 'a method handler', loader: `{ handler() { return 'loaded' } }` },
    {
      name: 'a spread after the handler',
      loader: `{ handler: () => 'loaded', ...defaults }`,
      declarations: `const defaults = { staleReloadMode: 'blocking' as const }\n`,
    },
  ])(
    'a split loader in object form with $name loads route data',
    async ({ loader, declarations }) => {
      expect(await loadWithSplitLoader(loader, declarations)).toEqual([
        null,
        'loaded',
      ])
    },
  )
})

// The words of the ids a dev server serves the split component under (query
// keys, else the file name), whatever the compiler names them.
async function splitIdNames(route: string) {
  const loaded = await loadRoute(route, { filename: 'routes/index.tsx' })
  const { ids } = await loaded.modules()
  const names = new Set<string>()
  for (const [label, id] of Object.entries(ids)) {
    if (label === 'reference') {
      continue
    }
    const url = new URL(id, 'http://app.invalid')
    const keys = [...url.searchParams.keys()]
    if (keys.length > 0) {
      keys.forEach((key) => names.add(key))
    } else if (url.pathname !== loaded.url) {
      names.add(
        url.pathname
          .split('/')
          .at(-1)!
          .replace(/\.[^.]*$/, ''),
      )
    }
  }
  return [
    ...new Set([...names].flatMap((name) => name.match(/[\w.-]+/g) ?? [])),
  ]
}

describe('app paths', () => {
  const route = `${head}export const Route = createFileRoute('/')({
  component: () => <p>index</p>,
})`
  const script = `return await entry.render(entry.Route.options.component)`

  // main: a module whose path contains `tsr-split` compiles as a split chunk
  test('an app in a directory whose name contains what split module ids contain builds and preloads a split component', async () => {
    const names = await splitIdNames(route)
    expect(names).not.toEqual([])
    for (const name of names) {
      expect(
        await buildAndRun(route, script, {
          prefix: `.regression-build-${name}-demo-`,
        }),
        `an app in a directory named after ${name}`,
      ).toBe('<p>index</p>')
    }
  })
})

describe('code that reads a split binding', () => {
  // main: "PostsPage is not defined" when head() runs
  test.each(['vite', 'rspack'] as const)(
    'an imported split component that head() reads renders, and head() reads it (%s build)',
    async (bundler) => {
      const app = await build({
        bundler,
        env: 'ssr',
        minify: false,
        files: routeApp(
          `${head}import { PostsPage } from '../posts-page'
export const Route = createFileRoute('/')({
  component: PostsPage,
  head: () => ({ meta: [{ title: PostsPage.title }] }),
})
`,
          {
            files: {
              'posts-page.tsx': `export function PostsPage() {
  return <p>posts</p>
}
PostsPage.title = 'Posts'
`,
            },
          },
        ),
      })
      const { result } = await app.run(
        `return [entry.Route.options.head().meta[0].title, await entry.render(entry.Route.options.component)]`,
      )
      expect(result).toEqual(['Posts', '<p>posts</p>'])
    },
  )

  // main: the import is removed, the unsplit option throws (#8914); the page
  // ships once, with the route module.
  describe.each([
    {
      form: 'a named import, component and pendingComponent',
      importLine: `import { Page } from '../page'`,
      options: ['component', 'pendingComponent'],
    },
    {
      form: 'a default import, component and pendingComponent',
      importLine: `import Page from '../page'`,
      options: ['component', 'pendingComponent'],
    },
    {
      form: 'a named import, pendingComponent and errorComponent',
      importLine: `import { Page } from '../page'`,
      options: ['pendingComponent', 'errorComponent'],
    },
  ])('$form', ({ importLine, options }) => {
    test.each(['vite', 'rsbuild'] as const)(
      'an imported component read by a split and an unsplit option renders from both (%s build)',
      async (bundler) => {
        const files = routeApp(
          `${head}${importLine}
export const Route = createFileRoute('/')({
${options.map((option) => `  ${option}: Page,\n`).join('')}})
`,
          {
            files: {
              'page.tsx': `export function Page() {
  return <p>MARK_PAGE_8914</p>
}
export default Page
`,
            },
          },
        )
        const app =
          bundler === 'vite'
            ? await build({ bundler, env: 'ssr', minify: false, files })
            : await buildWithRsbuild({ files })
        const { result } = await app.run(
          `return [${options.map((option) => `await entry.render(entry.Route.options.${option})`).join(', ')}]`,
        )
        expect({
          rendered: result,
          page: app.locate('MARK_PAGE_8914'),
          split: app.lazy.length > 0,
        }).toEqual({
          rendered: ['<p>MARK_PAGE_8914</p>', '<p>MARK_PAGE_8914</p>'],
          page: { eager: [expect.any(String)], lazy: [] },
          split: true,
        })
      },
    )
  })
})
