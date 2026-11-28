/**
 * A production build of a React Start app with RSC enabled on Rsbuild
 * (`rsc-app.ts`: `rsbuild build`, served by `rsbuild preview`) in a real
 * page: a server function only its route's component calls (SPEC J4.1, J2:
 * the component is split, the server fn's module renders on the server
 * with its SSR stub). The dev counterpart is rsc-start-rsbuild.test.ts.
 * Pinned in the same build: server fns only client-only code imports
 * (`client-only-reach-app.ts`).
 */
import { aroundAll, expect, test } from 'vitest'
import {
  clickOutcome,
  clientOnlyPositions,
  clientOnlyReachFiles,
} from './client-only-reach-app'
import {
  answeredText,
  openRscRsbuildPreviewServer,
  waitForHydration,
} from './rsc-app'
import {
  blankPage,
  openRscPage,
  startRscRsbuildPreviewServer,
} from './rsc-serial'
import {
  answer,
  expectOnlyClientCalledFnsCallable,
  privateFnFiles,
  publicCounterFiles,
} from './rsc-reach-app'
import { callFromPage } from './rsc-start-page'
import type { RscPreviewServer } from './rsc-app'

let server: RscPreviewServer & { errors: Array<string> }

aroundAll(async (runSuite) => {
  server = await openRscRsbuildPreviewServer({
    files: {
      ...privateFnFiles,
      ...clientOnlyReachFiles,
      // A server fn whose only importer is a `'use client'` component that
      // a server component renders.
      ...publicCounterFiles,
      'src/routes/component-fn.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn, useServerFn } from '@tanstack/react-start'
import { useState } from 'react'
const greet = createServerFn().handler(async () => 'MARK_HANDLER')
export const Route = createFileRoute('/component-fn')({
  component: Page,
})
function Page() {
  const call = useServerFn(greet)
  const [called, setCalled] = useState('')
  return (
    <main>
      <p data-testid="label">MARK_PAGE</p>
      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => call().then(setCalled)}>call</button>
    </main>
  )
}
`,
    },
  })
  try {
    await runSuite()
  } finally {
    await server.close()
  }
})

// Found by the react-start/rsc e2e app (rsbuild-ssr): the SSR output named
// the server fn's SSR stub without importing it, so every page failed.
test("a server fn only its route's component calls renders on the server and answers the browser", async () => {
  expect(server.errors).toEqual([])
  const page = await openRscPage(server, '/component-fn')
  await page.locator('[data-testid=label]', { hasText: /MARK_PAGE/ }).waitFor()
  await waitForHydration(page)
  await callFromPage(page, /called MARK_HANDLER/)
})

// SPEC J4.2: a server fn the client calls is callable by id (#7943): the
// server compilation's last settlement run builds the resolver again once
// the client compiled, from what it calls.
test("a server fn only a 'use client' component of a server component imports runs when clicked", async () => {
  const page = await openRscPage(server, '/client-ref')
  await page.locator('[data-testid=counter]').waitFor()
  await waitForHydration(page)
  await page.locator('[data-testid=counter]').click()
  expect(
    await answeredText(page, '[data-testid=counter]', /MARK_COUNTER|error/),
  ).toBe('counter MARK_COUNTER')
})

// SPEC J4.2: a server fn only client-only code imports (`<ClientOnly>`
// children, `createClientOnlyFn` bodies, `<Hydrate>` fallbacks, which the
// SSR scan erases) is callable by id: the server compilation's last
// settlement run builds the resolver again once the client compiled, from
// what it calls.
test.for(clientOnlyPositions)(
  'a server fn only $position of a $where imports runs when clicked',
  async ({ name }) => {
    const page = await blankPage()
    expect(await clickOutcome(page, server, name)).toEqual(answer(name))
  },
)

// SPEC J4.2: in a production build only server functions client code
// calls are callable over HTTP. `internal` and `sameFile` are called by `greet`'s
// handler only (a server-origin call, which works); a request by its URL
// from the browser is refused, while the same request to `greet` answers.
// With a separate provider the provider builds before the client, so the
// refusal is decided where the HTTP handler runs, after the client built.
test('a server function only server code calls is not callable from the browser', async () => {
  const page = await blankPage()
  await expectOnlyClientCalledFnsCallable(page, server)
})

/** A production build of `privateFnFiles` with `options`, for one test. */
function privateFnServer(options: {
  start?: Record<string, unknown>
  tools?: Record<string, unknown>
}) {
  return startRscRsbuildPreviewServer({ ...options, files: privateFnFiles })
}

// The gate's ids are filled into the server's JS
// assets after the client built; a server output whose chunks are `.mjs`
// (the resolver sits in one) kept the placeholder, so every client call
// was refused. The entry stays `index.js`, which preview loads.
test('the browser calls a server fn of a server build whose chunks are .mjs', async () => {
  const page = await blankPage()
  const built = await privateFnServer({
    tools: {
      rspack: (
        config: { output: Record<string, unknown> },
        { environment }: { environment: { name: string } },
      ) => {
        if (environment.name === 'ssr') {
          config.output.filename = (data: { chunk?: { name?: string } }) =>
            data.chunk?.name === 'index' ? '[name].js' : '[name].mjs'
          config.output.chunkFilename = '[name].mjs'
        }
      },
    },
  })
  await expectOnlyClientCalledFnsCallable(page, built)
})

// Custom ids are text, not replacement patterns. With
// `$$` read as `$` the gate held `rv$greet` instead of `rv$$greet`: `greet`
// was refused and `internal`, a function only server code calls, answered;
// with `$&` the server bundle did not parse.
test('custom ids with $ patterns gate the same functions', async () => {
  const page = await blankPage()
  const ids: Record<string, string> = {
    greet_createServerFn_handler: 'rv$$greet',
    internal_createServerFn_handler: 'rv$greet',
    urls_createServerFn_handler: 'rv$&urls',
  }
  const built = await privateFnServer({
    start: {
      serverFns: {
        generateFunctionId: ({ functionName }: { functionName: string }) =>
          ids[functionName],
      },
    },
  })
  await expectOnlyClientCalledFnsCallable(page, built)
})

// SPEC J4.2: an app whose client calls no server fn builds; its
// server fns answer server code (the route's server-only loader) and the
// browser's request by id is refused, as the resolver of the client's
// empty publication gates it.
test('a client that calls no server fn: server code calls one, the browser is refused', async () => {
  const built = await startRscRsbuildPreviewServer({
    files: {
      'src/quiet/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const serverOnly = createServerFn().handler(() => 'MARK_SERVER_ONLY')
`,
      'src/routes/quiet.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'
import { createClientRpc } from '@tanstack/react-start/client-rpc'
import { serverOnly } from '../quiet/fns'
const load = createServerOnlyFn(async () => ({
  value: await serverOnly(),
  url: serverOnly.url,
}))
export const Route = createFileRoute('/quiet')({
  loader: () => load(),
  component: Page,
})
if (typeof window !== 'undefined') {
  // Start's own client RPC of an id: the request a stub would send
  ;(window as any).callId = async (id: string) => {
    try {
      const reply = await createClientRpc(id)({})
      return 'error' in reply ? 'refused' : 'answered ' + String(reply.result)
    } catch {
      return 'refused'
    }
  }
}
function Page() {
  const data = Route.useLoaderData()
  return (
    <main>
      <p data-testid="value">{data.value}</p>
      <p data-testid="url">{data.url}</p>
    </main>
  )
}
`,
    },
  })
  expect(built.errors).toEqual([])
  const page = await openRscPage(built, '/quiet')
  await page
    .locator('[data-testid=value]', { hasText: /MARK_SERVER_ONLY/ })
    .waitFor()
  await waitForHydration(page)
  const url = (await page.locator('[data-testid=url]').textContent())!
  const id = url.slice(url.lastIndexOf('/') + 1)
  expect(await page.evaluate((fnId) => (window as any).callId(fnId), id)).toBe(
    'refused',
  )
})
