// @vitest-environment node
import { expect, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createRequestHandler } from '../src/ssr/server'
import { createTestRouter } from './routerTestUtils'
import type { SsrStreamingOption } from '../src/ssr/server'

const root = new BaseRootRoute({})
const page = new BaseRoute({
  getParentRoute: () => root,
  path: 'post/$id',
  loader: ({ params }) => ({ title: `Post ${params.id}` }),
})
const routeTree = root.addChildren([page])
const createRouter = () => createTestRouter({ routeTree, isServer: true })
const browser =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const bot = 'Googlebot/2.1 (+http://www.google.com/bot.html)'
const cases: Array<
  [string, string, SsrStreamingOption | undefined, boolean | undefined]
> = [
  ['no read', browser, undefined, undefined],
  ['default browser', browser, undefined, true],
  ['default bot', bot, undefined, false],
  ['force progressive', bot, { render: true }, true],
  ['force held', browser, { render: false }, false],
  [
    'sync policy',
    browser,
    ({ matches }) => ({ render: matches.length > 1 }),
    true,
  ],
  [
    'promised policy',
    browser,
    async ({ matches }) => ({ render: matches.length > 1 }),
    true,
  ],
]

for (const [name, userAgent, streaming, expected] of cases) {
  test(`SSR streaming: ${name}`, async ({ bench }) => {
    const init = { headers: { 'user-agent': userAgent } }
    const ssr = { streaming }
    const run = () =>
      createRequestHandler({
        createRouter,
        request: new Request('http://localhost/post/42', init),
        ssr,
      })(
        ({ router }) =>
          new Response(null, {
            status:
              expected === undefined || router.serverSsr!.shouldStream('render')
                ? 200
                : 202,
          }),
      )

    expect((await run()).status).toBe(expected === false ? 202 : 200)
    await bench(name, async () => {
      await run()
    }).run()
  })
}
