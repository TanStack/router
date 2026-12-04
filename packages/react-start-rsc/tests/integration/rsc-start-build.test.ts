/**
 * Vite production builds with RSC in a real page: each environment's entry
 * of a dependency (SPEC J4.3, J4.16, J4.12), env-only fns in handlers
 * (J4.10), and server component CSS with each RSC helper (J7.2, J7.3).
 */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect } from 'vitest'
import {
  answeredText,
  computedStyle,
  openRscPreviewServer,
  waitForHydration,
} from './rsc-app'
import { HELPER_CARD_BACKGROUND, helperRow } from './rsc-css-rsbuild-app'
import {
  expectOnlyClientCalledFnsCallable,
  privateFnFiles,
  publicCounterFiles,
} from './rsc-reach-app'
import { callFromPage, envMarkerFiles } from './rsc-start-page'
import { test } from './test'
import type { RscPreviewServer } from './rsc-app'

const cssRow = (key: string, imports: string, body: string) => ({
  [`src/rows/${key}.tsx`]: `import { createServerFn } from '@tanstack/react-start'
${imports}
import styles from './${key}.module.css'
function Card({ children }: { children?: React.ReactNode }) {
  return <div className={styles.card} data-testid="card">MARK_CARD{children}</div>
}
export const render = createServerFn().handler(async () => {
  ${body}
})
`,
  // scoped class names hash the content: keep rows distinct
  [`src/rows/${key}.module.css`]: `/* ${key} */\n.card { background: #fef3c7; }\n`,
})

const CARD_BACKGROUND = 'rgb(254, 243, 199)'

const files = {
  ...envMarkerFiles,
  ...helperRow.files,
  ...cssRow(
    'renderable',
    `import { renderServerComponent } from '@tanstack/react-start/rsc'`,
    `return renderServerComponent(<Card />)`,
  ),
  ...cssRow(
    'composite',
    `import { createCompositeComponent } from '@tanstack/react-start/rsc'`,
    `return createCompositeComponent((props) => <Card>{props.children}</Card>)`,
  ),
  ...cssRow(
    'flight',
    `import { renderToReadableStream } from '@tanstack/react-start/rsc'`,
    `return new Response(renderToReadableStream(<Card />), {
    headers: { 'Content-Type': 'text/x-component' },
  })`,
  ),
  ...cssRow(
    'identifier',
    `import { renderToReadableStream } from '@tanstack/react-start/rsc'`,
    `const node = <Card />
  return new Response(renderToReadableStream(node), { headers: { 'Content-Type': 'text/x-component' } })`,
  ),
  ...cssRow(
    'spread',
    `import { renderToReadableStream } from '@tanstack/react-start/rsc'`,
    `const args = [<Card />] as const
  return new Response(renderToReadableStream(...args), { headers: { 'Content-Type': 'text/x-component' } })`,
  ),
  // `createContext` is not in React's `react-server` build
  'src/routes/context.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { createContext, useContext } from 'react'
const Theme = createContext('MARK_THEME')
const getData = createServerFn().handler(async () => 'MARK_DATA')
export const Route = createFileRoute('/context')({
  loader: () => getData(),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  const theme = useContext(Theme)
  return <p data-testid="label">{theme} {data}</p>
}
`,
  // A renderable payload of named slots, one of them named `data`.
  'src/routes/slots.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
const getSlots = createServerFn().handler(() =>
  renderServerComponent({ header: <h1>MARK_HEADER</h1>, data: <p>MARK_SLOT_DATA</p> }),
)
export const Route = createFileRoute('/slots')({
  loader: async () => ({ slots: await getSlots() }),
  component: Page,
})
function Page() {
  const { slots } = Route.useLoaderData()
  return <main data-testid="slots">{slots.header}{slots.data}</main>
}
`,
  'src/routes/nested.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useState } from 'react'
const fns = { make: createServerFn().handler(async () => 'MARK_NESTED_FN') }
export const Route = createFileRoute('/nested')({ component: Page })
function Page() {
  const [called, setCalled] = useState('')
  return (
    <main>
      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => fns.make().then(setCalled)}>MARK_NESTED_PAGE</button>
    </main>
  )
}
`,
  ...publicCounterFiles,
  // names only createServerFn: env-only fns come through renamed re-exports
  'src/aliased/env.ts': `export { createServerOnlyFn as makeServerOnly, createClientOnlyFn as makeClientOnly } from '@tanstack/react-start'
`,
  'src/aliased/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { makeClientOnly, makeServerOnly } from './env'
const readSecret = makeServerOnly(() => 'MARK_ALIASED_SERVER_ONLY')
const readBrowser = makeClientOnly(() => 'MARK_ALIASED_CLIENT_ONLY')
export const readAliased = createServerFn().handler(() => {
  let clientOnly = 'threw'
  try {
    clientOnly = readBrowser()
  } catch {}
  return 'server-only ' + readSecret() + ' client-only ' + clientOnly
})
`,
  'src/routes/aliased.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { readAliased } from '../aliased/fns'
export const Route = createFileRoute('/aliased')({
  loader: () => readAliased(),
  component: Page,
})
function Page() {
  const [called, setCalled] = useState('')
  return (
    <main>
      <p data-testid="loaded">loaded {Route.useLoaderData()}</p>
      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => readAliased().then(setCalled)}>call</button>
    </main>
  )
}
`,
  'src/handler-fns/fns.ts': `import { createClientOnlyFn, createIsomorphicFn, createServerFn } from '@tanstack/react-start'
export const clientOnly = createServerFn().handler(createClientOnlyFn(() => 'MARK_CLIENT_ONLY_IMPL'))
export const isomorphic = createServerFn().handler(
  createIsomorphicFn().server(() => 'MARK_ISO_SERVER').client(() => 'MARK_ISO_CLIENT'),
)
`,
  'src/routes/handler-fns.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { clientOnly, isomorphic } from '../handler-fns/fns'
const outcome = () =>
  clientOnly().then(
    (value) => 'returned ' + value,
    () => 'threw',
  )
export const Route = createFileRoute('/handler-fns')({
  loader: async () => ({ isomorphic: await isomorphic(), clientOnly: await outcome() }),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  const [called, setCalled] = useState('')
  return (
    <main>
      <p data-testid="loaded">loaded {data.isomorphic} {data.clientOnly}</p>
      <p data-testid="called">called {called}</p>
      <button
        data-testid="call"
        onClick={() => Promise.all([isomorphic(), outcome()]).then((values) => setCalled(values.join(' ')))}
      >
        call
      </button>
    </main>
  )
}
`,
  'src/routes/control.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { render as renderable } from '../rows/renderable'
import { render as composite } from '../rows/composite'
import { render as flight } from '../rows/flight'
export const Route = createFileRoute('/control')({ component: Control })
function Control() {
  return <main data-testid="control">{[renderable, composite, flight].map((render, index) => <a key={index} href={render.url}>caller</a>)}</main>
}
`,
  'src/routes/css.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { CompositeComponent, createFromFetch } from '@tanstack/react-start/rsc'
import { useEffect, useState } from 'react'
import { render as renderable } from '../rows/renderable'
import { render as composite } from '../rows/composite'
import { render as flight } from '../rows/flight'
import { render as identifier } from '../rows/identifier'
import { render as spread } from '../rows/spread'
export const Route = createFileRoute('/css')({
  loader: async () => ({ renderable: await renderable(), composite: await composite() }),
  component: Page,
})
function Flight({ render = flight }: { render?: typeof flight }) {
  const [tree, setTree] = useState<unknown>(null)
  useEffect(() => {
    createFromFetch(render()).then(setTree)
  }, [])
  return <>{tree as React.ReactNode}</>
}
function Page() {
  const data = Route.useLoaderData()
  return (
    <main>
      <section data-row="renderable">{data.renderable}</section>
      <section data-row="composite">
        <CompositeComponent src={data.composite}>
          <em>MARK_SLOT</em>
        </CompositeComponent>
      </section>
      <section data-row="flight"><Flight /></section>
      <section data-row="identifier"><Flight render={identifier} /></section>
      <section data-row="spread"><Flight render={spread} /></section>
    </main>
  )
}
`,
}

async function codeOf(dir: string): Promise<Array<string>> {
  const entries = await readdir(path.join(server.root, dir), {
    recursive: true,
    withFileTypes: true,
  })
  return Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        readFile(path.join(entry.parentPath, entry.name), 'utf8'),
      ),
  )
}

let server: RscPreviewServer

describe('Vite production build with RSC', () => {
  test.aroundAll(async (runSuite, { fileRoot }) => {
    server = await openRscPreviewServer(
      {
        files: { ...files, ...privateFnFiles },
        config: {
          // Bundled: `rsc` leaves a dependency external, imported with Node's conditions
          environments: { rsc: { resolve: { noExternal: ['env-marker'] } } },
          build: { minify: false },
        },
      },
      fileRoot,
    )
    try {
      await runSuite()
    } finally {
      await server.close()
    }
  })

  // SPEC J4.3, J4.16, J4.12
  test('each environment runs its own entry of a dependency; the provider runs the handler', async ({
    pageErrors,
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/env')
    await page
      .locator('[data-testid=label]', {
        hasText: /ssr MARK_DEFAULT provider MARK_REACT_SERVER:1/,
      })
      .waitFor()
    await waitForHydration(page)
    await callFromPage(page, /called MARK_REACT_SERVER:1/)
    await page.locator('[data-testid=where]').click()
    await page
      .locator('[data-testid=browser]', { hasText: /browser MARK_BROWSER/ })
      .waitFor()
    const client = await codeOf('dist/client')
    expect({
      browser: client.some((code) => code.includes('MARK_BROWSER')),
      server: client.some((code) =>
        /MARK_REACT_SERVER|MARK_DEFAULT/.test(code),
      ),
    }).toEqual({ browser: true, server: false })
    expect(pageErrors).toEqual([])
  })

  // SPEC J4.1, J4.14
  test("a server fn runs in the provider next to its route module's client-only code", async ({
    pageErrors,
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/context')
    await page
      .locator('[data-testid=label]', { hasText: /^MARK_THEME MARK_DATA$/ })
      .waitFor()
    expect(pageErrors).toEqual([])
  })

  // A renderable payload's slots render by name, `data` included.
  test('each slot of a renderable payload renders, one named data included', async ({
    pageErrors,
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/slots')
    await waitForHydration(page)
    await page
      .locator('[data-testid=slots]', {
        hasText: /^MARK_HEADERMARK_SLOT_DATA$/,
      })
      .waitFor()
    expect(pageErrors).toEqual([])
  })

  // SPEC J4.1, J4.12, J4.14: no route component code in any rsc file
  test('a hoisted server fn only the split component calls', async ({
    pageErrors,
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/nested')
    await waitForHydration(page)
    await callFromPage(page, /called MARK_NESTED_FN/)
    const client = await codeOf('dist/client')
    const rsc = await codeOf('dist/server/rsc')
    expect({
      handlerInClient: client.some((code) => code.includes('MARK_NESTED_FN')),
      handlerInRsc: rsc.some((code) => code.includes('MARK_NESTED_FN')),
      pageInRsc: rsc.some((code) => code.includes('MARK_NESTED_PAGE')),
    }).toEqual({ handlerInClient: false, handlerInRsc: true, pageInRsc: false })
    expect(pageErrors).toEqual([])
  })

  test.for([
    // SPEC J4.10, J4.12, G11
    {
      title:
        'a server fn handler compiles env-only fns of renamed re-exports in the provider',
      pathname: '/aliased',
      expected: 'server-only MARK_ALIASED_SERVER_ONLY client-only threw',
      dir: 'dist/client',
      absent: ['MARK_ALIASED_SERVER_ONLY'],
    },
    // SPEC J4.9, J4.10
    {
      title:
        'a server fn whose handler is an env-only or isomorphic call runs it compiled for the server',
      pathname: '/handler-fns',
      expected: 'MARK_ISO_SERVER threw',
      dir: 'dist/server/rsc',
      absent: ['MARK_CLIENT_ONLY_IMPL', 'MARK_ISO_CLIENT'],
    },
  ])(
    '$title',
    async (
      { pathname, expected, dir, absent },
      { pageErrors, openRscPage },
    ) => {
      const page = await openRscPage(server, pathname)
      await page
        .locator('[data-testid=loaded]', {
          hasText: new RegExp(`loaded ${expected}`),
        })
        .waitFor()
      await waitForHydration(page)
      await callFromPage(page, new RegExp(`called ${expected}`))
      const built = await codeOf(dir)
      expect(
        absent.filter((marker) => built.some((code) => code.includes(marker))),
      ).toEqual([])
      expect(pageErrors).toEqual([])
    },
  )

  // SPEC J4.2, #7943
  test("a server fn only a 'use client' component of a server component imports runs when clicked", async ({
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/client-ref')
    await page.locator('[data-testid=counter]').waitFor()
    await waitForHydration(page)
    await page.locator('[data-testid=counter]').click()
    expect(
      await answeredText(page, '[data-testid=counter]', /MARK_COUNTER/),
    ).toBe('counter MARK_COUNTER')
  })

  // SPEC J4.2: `internal` and `sameFile` are called only by `greet`'s handler
  test('a server function only server code calls is not callable from the browser', async ({
    page,
  }) => {
    await expectOnlyClientCalledFnsCallable(page, server)
  })

  test('loading the client callers without an RSC result supplies no server CSS', async ({
    pageErrors,
    openRscPage,
  }) => {
    const page = await openRscPage(server, '/control')
    await page.locator('[data-testid=control]', { hasText: /caller/ }).waitFor()
    await waitForHydration(page)
    const css = await page.evaluate(() =>
      [...document.styleSheets]
        .flatMap((sheet) => {
          try {
            return [...sheet.cssRules].map((rule) => rule.cssText)
          } catch {
            return []
          }
        })
        .join('\n'),
    )
    expect(css).not.toMatch(/254, 243, 199|#fef3c7/i)
    expect(pageErrors).toEqual([])
  })

  test.for(['identifier', 'spread'])(
    'production %s stream still renders without development warnings',
    async (row, { pageErrors, openRscPage }) => {
      const page = await openRscPage(server, '/css')
      await page
        .locator(`section[data-row=${row}]`, { hasText: /MARK_CARD/ })
        .waitFor()
      await waitForHydration(page)
      expect(
        [
          ...server.messages,
          ...(await page.consoleMessages()).map((message) => message.text()),
        ].filter((message) => /renderToReadableStream/.test(message)),
      ).toEqual([])
      expect(pageErrors).toEqual([])
    },
  )

  // SPEC J7.1, J7.2
  test.for([
    {
      title: 'a render call in a helper module styles the server component',
      pathname: helperRow.path,
      selector: '[data-testid=helper-card]',
      background: HELPER_CARD_BACKGROUND,
    },
    ...['renderable', 'composite', 'flight'].map((row) => ({
      title: `the ${row} row styles its server component`,
      pathname: '/css',
      selector: `section[data-row=${row}] [data-testid=card]`,
      background: CARD_BACKGROUND,
    })),
  ])(
    '$title',
    async (
      { pathname, selector, background },
      { expect, pageErrors, openRscPage },
    ) => {
      const page = await openRscPage(server, pathname)
      await page.locator(selector).waitFor()
      await waitForHydration(page)
      await expect
        .poll(() => computedStyle(page, selector, 'background-color'), {
          timeout: 15_000,
        })
        .toBe(background)
      expect(pageErrors).toEqual([])
    },
  )
})
