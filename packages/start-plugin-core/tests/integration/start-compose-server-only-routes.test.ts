/**
 * Server-only routes among pages, built with Start's Vite and Rsbuild plugins
 * and served like a deployed app (SPEC J2.15, J1.9, J1.13, J2.14): the client
 * route tree keeps the pages and leaves out the server-only subtree, the server
 * keeps every route, and the route tree's types know them all.
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../file-end'
import { buildStartShared, startBundlers } from '../build-harness'
import { probeRoutePath } from '../request-probe'
import {
  openAppPage,
  pageEntries,
  rootDocument,
  routerFile,
  serveStartBuildShared,
  startPageEntries,
  typeCheck,
} from './start-compose-app'
import type { AppPage, ServedStartBuild } from './start-compose-app'
import type { StartBuild } from '../build-harness'

const head = `import { createFileRoute } from '@tanstack/react-router'\n`
const handler = (method: 'GET' | 'POST', text: string) =>
  `server: { handlers: { ${method}: () => new Response('${text}') } }`

const files = {
  ...startPageEntries,
  'src/routes/__root.tsx': rootDocument([
    '/',
    '/admin/users',
    '/spread',
    '/api/users',
    '/pair',
  ]),
  'src/routes/index.tsx': `${head}export const Route = createFileRoute('/')({ component: () => <p>MARK_HOME</p> })\n`,
  'src/routes/admin.tsx': `${head}export const Route = createFileRoute('/admin')({ ${handler('POST', 'MARK_ADMIN_HANDLER')} })\n`,
  'src/routes/admin/users.tsx': `${head}import { Buffer } from 'node:buffer'
const encode = (value: string) => Buffer.from(value).toString('base64')
export const Route = createFileRoute('/admin/users')({
  server: { handlers: { POST: () => new Response(encode('admin users')) } },
  component: () => <p>MARK_ADMIN_PAGE</p>,
})
`,
  'src/routes/api/route.tsx': `${head}export const Route = createFileRoute('/api')({ ${handler('GET', 'MARK_API_HANDLER')} })\n`,
  'src/routes/api/users.ts': `${head}export const Route = createFileRoute('/api/users')({ ${handler('GET', 'MARK_USERS_HANDLER')} })\n`,
  'src/routes/spread.tsx': `${head}const page = { component: () => <p>MARK_SPREAD_PAGE</p> }
export const Route = createFileRoute('/spread')({ ${handler('POST', 'MARK_SPREAD_HANDLER')}, ...page })
`,
  'src/routes/pair.tsx': `${head}export const Route = createFileRoute('/pair')({ ${handler('POST', 'MARK_PAIR_HANDLER')} })\n`,
  'src/routes/pair.lazy.tsx': `import { createLazyFileRoute } from '@tanstack/react-router'
export const Route = createLazyFileRoute('/pair')({ component: () => <p>MARK_PAIR_PAGE</p> })
`,
  'src/router.ts': routerFile,
  'src/node-buffer.d.ts': `declare module 'node:buffer' {
  export const Buffer: { from(value: string): { toString(encoding: string): string } }
}
`,
  ...pageEntries,
}

const routeIds = `const ids = (route) => Object.values(route.children ?? {}).flatMap((child) => [
  child.id,
  ...ids(child),
])`

async function settledOutlet(page: AppPage, url: RegExp) {
  await page.page.waitForURL(url, { timeout: 5_000 })
  await page.page
    .locator('#app')
    .first()
    .filter({ hasNotText: /MARK_HOME/ })
    .waitFor({ state: 'attached', timeout: 5_000 })
    .catch(() => {})
  return page.text('#app')
}

const allRoutes = [
  '/',
  '/admin',
  '/admin/users',
  '/api',
  '/api/users',
  '/pair',
  '/spread',
]

const typeChecks = `import type { FileRouteTypes } from './routeTree.gen'
type Expect<T extends true> = T
export type Checks = [
  Expect<'/admin/users' extends FileRouteTypes['to'] ? true : false>,
  Expect<'/spread' extends FileRouteTypes['to'] ? true : false>,
  Expect<'/pair' extends FileRouteTypes['to'] ? true : false>,
  Expect<'/admin' extends FileRouteTypes['id'] ? true : false>,
  Expect<'/api' extends FileRouteTypes['id'] ? true : false>,
  Expect<'/api/users' extends FileRouteTypes['id'] ? true : false>,
]
`

describe.each(startBundlers)('%s build, served', (bundler) => {
  let build: StartBuild
  let served: ServedStartBuild
  let clientRoutes: Array<string>

  const building = closeAfterAll()
  const serving = closeAfterAll()
  beforeAll(async () => {
    build = await building(() =>
      buildStartShared({
        bundler,
        files,
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      }),
    )
    served = await serving(() => serveStartBuildShared(build))
    const page = await openPage(new URL('/', served.url).href)
    try {
      await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
      clientRoutes = await page.page.evaluate<Array<string>>(
        `(() => { ${routeIds}; return ids(globalThis.__app.getRouter().routeTree) })()`,
      )
    } finally {
      await page.close()
    }
  }, 60_000)

  test('the server route tree has every route', async () => {
    const { result } = await build.ssr.run(
      `${routeIds}\nreturn ids(entry.getRouter().routeTree)`,
    )
    expect(
      (result as Array<string>).filter((id) => id !== probeRoutePath).sort(),
    ).toEqual([...allRoutes].sort())
  })

  test('every server handler answers, and every page renders on the server', async () => {
    const text = async (pathname: string, method: 'GET' | 'POST' = 'GET') =>
      (await served.fetch(pathname, { method })).text()
    expect({
      admin: await text('/admin', 'POST'),
      adminUsers: await text('/admin/users', 'POST'),
      spread: await text('/spread', 'POST'),
      pair: await text('/pair', 'POST'),
      api: await text('/api'),
      users: await text('/api/users'),
      adminPage: await text('/admin/users'),
      spreadPage: await text('/spread'),
      pairPage: await text('/pair'),
    }).toEqual({
      admin: 'MARK_ADMIN_HANDLER',
      adminUsers: Buffer.from('admin users').toString('base64'),
      spread: 'MARK_SPREAD_HANDLER',
      pair: 'MARK_PAIR_HANDLER',
      api: 'MARK_API_HANDLER',
      users: 'MARK_USERS_HANDLER',
      adminPage: expect.stringContaining('MARK_ADMIN_PAGE'),
      spreadPage: expect.stringContaining('MARK_SPREAD_PAGE'),
      pairPage: expect.stringContaining('MARK_PAIR_PAGE'),
    })
  })

  test('the client build neither bundles nor warns about the builtin only a deleted handler reads', () => {
    expect(build.client.where('node:buffer')).toBe('nowhere')
    expectNoDiagnostic(build.client.warnings, {
      file: 'src/routes/admin/users.tsx',
      root: build.root,
    })
  })

  test('the generated route tree types every route', async () => {
    await writeFile(path.join(build.ssr.root, 'src/check.ts'), typeChecks)
    expect(
      typeCheck(build.ssr.root, [
        'src/routeTree.gen.ts',
        'src/check.ts',
        'src/node-buffer.d.ts',
      ]),
    ).toEqual([])
  })

  test('the client route tree keeps the page under its server-only ancestor, and the ancestor', () => {
    expect(clientRoutes).toEqual(
      expect.arrayContaining(['/', '/admin', '/admin/users']),
    )
  })

  // Rsbuild: only Start's Vite plugin prunes the client route tree.
  test('the client route tree leaves out the server-only subtree', () => {
    expect(clientRoutes.filter((id) => id.startsWith('/api'))).toEqual([])
  })

  test.for([
    // Vite: the route generator misses the spread component, so Start prunes
    // the route as server-only.
    {
      name: 'the client route tree keeps the page whose component is spread in',
      id: '/spread',
    },
    {
      name: 'the client route tree keeps the route whose component is in its lazy file',
      id: '/pair',
    },
  ])('$name', ({ id }) => {
    expect(clientRoutes).toContain(id)
  })

  test('client-side navigation reaches the page under the server-only ancestor', async () => {
    const page = await openAppPage(served, '/')
    await page.waitForText('MARK_HOME', { selector: '#app' })
    await page.follow('adminusers')
    await page.waitForText('MARK_ADMIN_PAGE', { selector: '#app' })
    await page.follow('home')
    await page.waitForText('MARK_HOME', { selector: '#app' })
    expect({ loads: page.loads(), errors: page.errors }).toEqual({
      loads: 1,
      errors: [],
    })
  })

  test.for([
    {
      name: 'client-side navigation reaches the page in a lazy file of a route with server handlers',
      link: 'pair',
      url: /\/pair$/,
      text: 'MARK_PAIR_PAGE',
    },
    {
      name: 'client-side navigation to a server-only route finds nothing',
      link: 'apiusers',
      url: /\/api\/users$/,
      text: 'MARK_NOT_FOUND',
    },
    {
      name: 'client-side navigation reaches the page whose component is spread in',
      link: 'spread',
      url: /\/spread$/,
      text: 'MARK_SPREAD_PAGE',
    },
  ])('$name', async ({ link, url, text }) => {
    const page = await openAppPage(served, '/')
    await page.waitForText('MARK_HOME', { selector: '#app' })
    await page.follow(link)
    expect(await settledOutlet(page, url)).toContain(text)
    expect(page.loads()).toBe(1)
  })
})
