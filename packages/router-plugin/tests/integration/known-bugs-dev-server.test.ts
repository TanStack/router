/**
 * Router plugin bugs main had on a running dev server after edits, fixed
 * (oracle/KNOWN-BUGS.md).
 */
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { describe, expect, test } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { routeHead } from '../build-harness'
import { routerDevServer } from '../dev-server'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

describe('a dev server compiling an edited route out of order', () => {
  // Imports the route module, then (at once unless `?later`) renders its
  // components and whether the component requested a module of its own.
  const page = {
    'index.html': `<!doctype html>
<html>
  <body>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`,
    'main.tsx': `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Route } from './routes/page'

performance.setResourceTimingBufferSize(10_000)
const requested = () =>
  performance
    .getEntriesByType('resource')
    .map((entry) => entry.name)
    .filter((name) => new URL(name).origin === location.origin)

async function renderRoute() {
let lazy = false
const rendered: Array<string> = []
const errors: Array<string> = []
const report = (error: unknown) => {
  errors.push(error instanceof Error ? error.message : String(error))
}
for (const option of ['component', 'errorComponent'] as const) {
  const component = (Route.options as Record<string, any>)[option]
  if (!component) {
    continue
  }
  const before = new Set(requested())
  await component.preload?.()
  if (option === 'component') {
    lazy = requested().some((name) => !before.has(name))
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container, {
    onCaughtError: report,
    onUncaughtError: report,
    onRecoverableError: report,
  })
  flushSync(() => root.render(createElement(component)))
  rendered.push(container.innerHTML)
}
;(window as any).__rendered = { rendered, errors, lazy }
}
;(window as any).__renderRoute = renderRoute
;(window as any).__routeLoaded = true
if (!location.search.includes('later')) {
  await renderRoute()
}
`,
  }

  async function renderInPage(server: DevServer) {
    const opened = await closeAtEnd(() => openPage(server.url!))
    try {
      return await renderedBy(opened)
    } finally {
      await opened.close()
    }
  }

  async function renderedBy(
    opened: BrowserPage,
  ): Promise<{ rendered: Array<string>; lazy: boolean }> {
    // (a page opened after an edit loads twice: the wait reads either)
    const result = await opened.page
      .waitForFunction(
        () =>
          (window as any).__rendered &&
          JSON.stringify((window as any).__rendered),
        undefined,
        { timeout: 15_000 },
      )
      .then(
        async (handle) =>
          JSON.parse((await handle.jsonValue()) as string) as {
            rendered: Array<string>
            errors: Array<string>
            lazy: boolean
          },
        () => undefined,
      )
    const errors = [...opened.errors, ...(result?.errors ?? [])]
    if (!result || errors.length > 0) {
      throw new Error(
        `the page did not render the route:\n${errors.join('\n') || '(no error)'}\nconsole:\n${opened.console.join('\n')}`,
      )
    }
    return { rendered: result.rendered, lazy: result.lazy }
  }

  // A page whose HMR client cannot connect loads the split modules after the
  // edit, before anything requests the route module; then a fresh page
  // renders the route as the dev server serves it now.
  async function editOutOfOrder(before: string, after: string) {
    const server = await routerDevServer({
      browser: true,
      config: {
        optimizeDeps: {
          include: [
            'react',
            'react/jsx-dev-runtime',
            'react-dom',
            'react-dom/client',
            '@tanstack/react-router',
          ],
        },
      },
      files: { ...page, 'routes/page.tsx': before },
    })
    const stale = await closeAtEnd(() => openPage('about:blank'))
    await stale.page.context().routeWebSocket(/./, (ws) => ws.close())
    await stale.page.goto(new URL('/?later', server.url).href)
    await stale.page.waitForFunction(() => (window as any).__routeLoaded)
    await server.edit({ 'routes/page.tsx': after })
    // (not judged: the old route module's render)
    await stale.page
      .evaluate(() => (window as any).__renderRoute())
      .catch(() => undefined)
    await stale.close()
    const { rendered, lazy } = await renderInPage(server)
    expect(lazy, 'loading the component requests a module of its own').toBe(
      true,
    )
    return rendered
  }

  const cards = (
    cardB: boolean,
  ) => `${routeHead()}function CardA() { return <b>A</b> }
${cardB ? 'let renders = 0\nfunction CardB() { renders++; return <i>{"B" + renders}</i> }\n' : ''}export const Route = createFileRoute('/page')({
  component: () => <p><CardA />${cardB ? '<CardB />' : ''}</p>,
  errorComponent: () => <p><CardA />${cardB ? '<CardB />' : ''}</p>,
})
`

  // main: split modules compiled before the route module use its previous
  // shared set ("Export 'CardB' is not defined", or two `CardB` states; #8504)
  test.each([
    {
      name: 'removing a component two split options render',
      before: cards(true),
      after: cards(false),
      expected: ['<p><b>A</b></p>', '<p><b>A</b></p>'],
    },
    {
      name: 'adding a component two split options render',
      before: cards(false),
      after: cards(true),
      expected: ['<p><b>A</b><i>B1</i></p>', '<p><b>A</b><i>B2</i></p>'],
    },
  ])(
    'a page loading the modules of the route file before the route module renders the edited route after $name',
    async ({ before, after, expected }) => {
      expect(await editOutOfOrder(before, after)).toEqual(expected)
    },
  )

  test('a page loading the modules of the route file before the route module renders the edited route after removing a helper of an exported component a split component renders', async () => {
    expect(
      await editOutOfOrder(
        `${routeHead()}const prefix = 'a'
const suffix = 'b'
export function Card() { return <b>{prefix}{suffix}</b> }
export const Route = createFileRoute('/page')({ component: () => <Card /> })
`,
        `${routeHead()}const prefix = 'a'
export function Card() { return <b>{prefix}</b> }
export const Route = createFileRoute('/page')({ component: () => <Card /> })
`,
      ),
    ).toEqual(['<b>a</b>'])
  })
})
