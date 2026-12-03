/**
 * Start's reading of route option keys: a missed key may leave a route unsplit,
 * but never prunes a route or leaves server code in the client bundle.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { buildStartShared, startBundlers } from '../build-harness'
import type { StartBuild } from '../build-harness'

const routeHead = `import { createFileRoute } from '@tanstack/react-router'
const Page = () => null
`

const pageOptions = [
  {
    name: 'a spread',
    head: `const clientOptions = { component: Page }\n`,
    options: `...clientOptions`,
  },
  {
    name: 'a computed key',
    head: `const key = 'component'\n`,
    options: `[key]: Page`,
  },
  { name: 'a method', head: '', options: `component() { return null }` },
  {
    name: 'an async method',
    head: '',
    options: `async loader() { return null }`,
  },
  { name: 'an accessor', head: '', options: `get component() { return Page }` },
]

const casts = [
  { name: 'as never', wrap: (options: string) => `(${options} as never)` },
  { name: 'as any', wrap: (options: string) => `(${options} as any)` },
  {
    name: 'satisfies',
    wrap: (options: string) => `(${options} satisfies Record<string, unknown>)`,
  },
]

const slug = (name: string) => name.replace(/\W+/g, '-')

describe.each(startBundlers)('%s build: server-only routes', (bundler) => {
  const files: Record<string, string> = {
    'src/routes/page.tsx': `${routeHead}export const Route = createFileRoute('/page')({ server: { handlers: {} }, component: Page })\n`,
    'src/routes/api.tsx': `${routeHead}export const Route = createFileRoute('/api')({ server: { handlers: {} } })\n`,
    'src/routes/string-keys.tsx': `${routeHead}export const Route = createFileRoute('/string-keys')({ 'server': { handlers: {} }, 'component': Page })\n`,
    'src/routes/string-keys-api.tsx': `${routeHead}export const Route = createFileRoute('/string-keys-api')({ 'server': { handlers: {} } })\n`,
    'src/routes/aliased.tsx': `${routeHead}const PageRoute = createFileRoute('/aliased')({ server: { handlers: {} }, component: Page })\nexport { PageRoute as Route }\n`,
    'src/routes/aliased-api.tsx': `${routeHead}const ApiRoute = createFileRoute('/aliased-api')({ server: { handlers: {} } })\nexport { ApiRoute as Route }\n`,
    // A `Route` written after its declaration is what the last write made
    'src/routes/reassigned.tsx': `${routeHead}import { page } from '../deps/reassigned-page'
export let Route = createFileRoute('/reassigned')({ server: { handlers: {} } })
Route = page
`,
    'src/deps/reassigned-page.tsx': `${routeHead}export const page = createFileRoute('/reassigned')({ component: Page })\n`,
    'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
    'src/entry.ts': `export { getRouter } from './router'\n`,
  }
  for (const { name, head, options } of pageOptions) {
    files[`src/routes/${slug(name)}.tsx`] =
      `${routeHead}${head}export const Route = createFileRoute('/${slug(name)}')({ server: { handlers: {} }, ${options} })\n`
  }
  for (const { name, wrap } of casts) {
    const marker = `MARK_CAST_${slug(name).toUpperCase().replace(/-/g, '_')}`
    files[`src/deps/${slug(name)}.ts`] =
      `export const handle = () => '${marker}'\n`
    files[`src/routes/cast-${slug(name)}.tsx`] =
      `${routeHead}import { handle } from '../deps/${slug(name)}'
export const Route = createFileRoute('/cast-${slug(name)}')(${wrap(
        `{ server: { handlers: { GET: () => handle() } }, component: Page }`,
      )})
`
  }

  let build: StartBuild
  let clientRoutes: Array<string>
  const opening = closeAfterAll()
  beforeAll(async () => {
    build = await opening(() =>
      buildStartShared({ bundler, files, entry: 'src/entry.ts' }),
    )
    clientRoutes = (
      await build.client.run(
        `return Object.values(entry.getRouter().routeTree.children ?? {}).map((route) => route.options.id)`,
      )
    ).result as Array<string>
  }, 60_000)

  describe.each([
    {
      name: 'string option keys',
      page: '/string-keys',
      api: '/string-keys-api',
    },
    { name: 'an aliased Route export', page: '/aliased', api: '/aliased-api' },
  ])('$name', ({ page, api }) => {
    test('a route with server handlers and a component is in the client route tree', () => {
      expect(clientRoutes).toContain(page)
    })

    test('a route with only server handlers is not in the client route tree', () => {
      expect(clientRoutes).not.toContain(api)
    })
  })

  test('a route whose Route export is reassigned to a route with a component is in the client route tree', () => {
    expect(clientRoutes).toContain('/reassigned')
  })

  describe.each(pageOptions)('$name', ({ name }) => {
    // Rsbuild does not prune the client route tree yet.
    test('a route with server handlers and these options is in the client route tree', () => {
      expect(clientRoutes).toContain(`/${slug(name)}`)
    })
  })

  describe.each(casts)('options wrapped in $name', ({ name }) => {
    test('a route with server handlers and a component is in the client route tree', () => {
      expect(clientRoutes).toContain(`/cast-${slug(name)}`)
    })

    test('the server handler code of the route is not in the client bundle', () => {
      const marker = `MARK_CAST_${slug(name).toUpperCase().replace(/-/g, '_')}`
      expect(build.client.where(marker)).toBe('nowhere')
    })
  })
})
