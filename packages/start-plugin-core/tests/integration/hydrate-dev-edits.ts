/**
 * The apps and the edit scenario of the `<Hydrate>` dev-server tests on Vite
 * and Rsbuild.
 */
import { expect } from 'vitest'
import { startServerEntryFiles } from '../dev-server'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

/**
 * Which of them the page downloaded, not when their top-level code runs (SPEC
 * J5.6, G3).
 */
const childModules = Object.fromEntries(
  ['a', 'b'].map((name) => [
    `src/child-${name}.ts`,
    `export const probe = 'child-${name}-exclusive-marker'\n`,
  ]),
)

export const reactOptimizeDeps = {
  include: [
    'react',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
    '@tanstack/react-router',
    '@tanstack/react-router > @tanstack/router-core > seroval',
    '@tanstack/react-router > @tanstack/router-core > seroval-plugins/web',
  ],
}

export const reactApp = {
  ...childModules,
  ...startServerEntryFiles,
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient), {
  onRecoverableError: (error) => {
    ;((globalThis as any).__recoverable ??= []).push(String(error))
  },
})
`,
  'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/counter.tsx': `import { useState } from 'react'
export function Counter(props: { label: string }) {
  const [clicks, setClicks] = useState(0)
  return <button data-label={props.label} onClick={() => setClicks(clicks + 1)}>{props.label + ':' + clicks}</button>
}
`,
}
export const reactWidgets = (
  children: string,
  label: string,
) => `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { probe as probeA } from './child-a'
import { probe as probeB } from './child-b'
import { useEffect, useState } from 'react'
function Child(props: { name: string; label: string; probe: string }) {
  const [clicks, setClicks] = useState(0)
  useEffect(() => {
    const page = globalThis as any
    page.__effects = (page.__effects ?? 0) + 1
    return () => {
      page.__effects -= 1
    }
  }, [])
  return <button data-child={props.name} onClick={() => setClicks(clicks + 1)}>{props.name + ' ' + props.label + ' ' + clicks}</button>
}
export function Widgets() {
  const label = '${label}'
  return (
    <div>
      <section><Hydrate when={interaction()}><Child name="a" label={label} probe={probeA} />${children}</Hydrate></section>
      <section><Hydrate when={interaction()}><Child name="b" label={label} probe={probeB} />${children}</Hydrate></section>
    </div>
  )
}
`

export const solidApp = {
  ...childModules,
  'harness/client-entry.ts': `import { createComponent, hydrate } from 'solid-js/web'
import { StartClient, hydrateStart } from '@tanstack/solid-start/client'
hydrateStart().then((router) => {
  hydrate(() => createComponent(StartClient, { router }), document)
})
`,
  'harness/server-entry.ts': `export { default } from '@tanstack/solid-start/server-entry'\n`,
  'src/router.ts': `import { createRouter } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/solid-router'
import { HydrationScript } from 'solid-js/web'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated() ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/solid-router'
import { Widgets } from '../widgets'
export const Route = createFileRoute('/')({ component: Widgets })
`,
}

export const solidRouteWithBoundary = {
  'src/counter.tsx': `import { createSignal } from 'solid-js'
export function Counter(props: { label: string }) {
  const [clicks, setClicks] = createSignal(0)
  return <button data-label={props.label} onClick={() => setClicks(clicks() + 1)}>{props.label + ':' + clicks()}</button>
}
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/solid-router'
import { Hydrate } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <section><Hydrate when={interaction()}><Counter label="child" /></Hydrate></section>
}
`,
}

export async function expectRouteBoundaryCounts(browser: BrowserPage) {
  const scripts = () =>
    browser.page.evaluate(
      () =>
        performance
          .getEntriesByType('resource')
          .filter(
            (entry) =>
              (entry as PerformanceResourceTiming).initiatorType === 'script',
          ).length,
    )
  await browser.waitForText('hydrated', {
    selector: '[data-testid=hydrated]',
  })
  expect(await browser.text('[data-label=child]')).toBe('child:0')
  const beforeClick = await scripts()
  await browser.page.locator('[data-label=child]').click()
  await browser.waitForText('child:1', { selector: '[data-label=child]' })
  expect({
    loadedByClick: (await scripts()) > beforeClick,
    errors: browser.errors,
  }).toEqual({ loadedByClick: true, errors: [] })
}

export const solidWidgets = (
  children: string,
  label: string,
) => `import { Hydrate } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { probe as probeA } from './child-a'
import { probe as probeB } from './child-b'
import { createSignal, onCleanup, onMount } from 'solid-js'
function Child(props: { name: string; label: string; probe: string }) {
  const [clicks, setClicks] = createSignal(0)
  onMount(() => {
    const page = globalThis as any
    page.__effects = (page.__effects ?? 0) + 1
    onCleanup(() => {
      page.__effects -= 1
    })
  })
  return <button data-child={props.name} onClick={() => setClicks(clicks() + 1)}>{props.name + ' ' + props.label + ' ' + clicks()}</button>
}
export function Widgets() {
  const label = '${label}'
  return (
    <div>
      <section><Hydrate when={interaction()}><Child name="a" label={label} probe={probeA} />${children}</Hydrate></section>
      <section><Hydrate when={interaction()}><Child name="b" label={label} probe={probeB} />${children}</Hydrate></section>
    </div>
  )
}
`

export async function editLoadedChild(
  server: { edit: (files: Record<string, string>) => Promise<unknown> },
  browser: BrowserPage,
  widgets: (children: string, label: string) => string,
) {
  const { page } = browser
  const childRequests = async () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((url) => /child-[ab]\.ts(?:\?|$)/.test(url)),
    )
  const inspected = new Map<string, string>()
  const downloaded = async (name: 'a' | 'b') => {
    const urls = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((entry) =>
          ['script', 'link'].includes(
            (entry as PerformanceResourceTiming).initiatorType,
          ),
        )
        .map((entry) => entry.name),
    )
    await Promise.all(
      urls
        .filter((url) => !inspected.has(url))
        .map(async (url) => {
          const response = await page.request.get(url)
          inspected.set(url, await response.text())
        }),
    )
    return [...inspected.values()].some((body) =>
      body.includes(`child-${name}-exclusive-marker`),
    )
  }
  const expectBNotLoaded = async (b: string) => {
    if (b === 'b capture-v1 0v1') {
      expect(await downloaded('b')).toBe(false)
      expect(
        (await childRequests()).filter((url) => url.includes('child-b.ts')),
      ).toEqual([])
    }
  }
  expect(await downloaded('a')).toBe(false)
  expect(await downloaded('b')).toBe(false)
  expect(await childRequests()).toEqual([])
  const section = (name: string) =>
    page.evaluate(
      (selector) =>
        document.querySelector(selector)?.closest('section')?.textContent ?? '',
      `[data-child=${name}]`,
    )
  /**
   * Solid's hot update re-renders the module's components one after the other.
   */
  const step = async () => {
    const read = async () => ({
      a: await section('a'),
      b: await section('b'),
      ...(await page.evaluate(() => ({
        effects: (globalThis as any).__effects ?? 0,
        recoverable: (globalThis as any).__recoverable ?? [],
      }))),
    })
    const deadline = Date.now() + 10_000
    let last = await read()
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      const next = await read()
      if (next.a && next.b && JSON.stringify(next) === JSON.stringify(last)) {
        return next as {
          a: string
          b: string
          effects: number
          recoverable: Array<string>
        }
      }
      if (Date.now() > deadline) {
        throw new Error(`the page did not settle: ${JSON.stringify(next)}`)
      }
      last = next
    }
  }
  const shows = (name: string, expected: string) =>
    expect.poll(() => section(name), { timeout: 10_000 }).toContain(expected)
  const open = async (name: string, mounted: number, expected: string) => {
    const child = page.locator(`[data-child=${name}]`)
    await child.hover()
    await expect
      .poll(() => page.evaluate(() => (globalThis as any).__effects ?? 0), {
        timeout: 10_000,
      })
      .toBe(mounted)
    await child.click()
    await shows(name, expected)
  }
  await open('a', 1, 'a capture-v1 1')
  const opened = await step()
  expect(await downloaded('b')).toBe(false)

  await server.edit({ 'src/widgets.tsx': widgets('<i>v2</i>', 'capture-v1') })
  await shows('a', 'v2')
  const childrenEdited = await step()
  await expectBNotLoaded(childrenEdited.b)

  await server.edit({ 'src/widgets.tsx': widgets('<i>v2</i>', 'capture-v2') })
  await shows('a', 'capture-v2')
  const captureEdited = await step()
  await expectBNotLoaded(captureEdited.b)

  await open('b', 2, 'b capture-v2 1')
  const siblingOpened = await step()
  expect(await downloaded('b')).toBe(true)
  return { opened, childrenEdited, captureEdited, siblingOpened }
}

/**
 * A loaded child shows each edit (a remount is allowed); one whose code had not
 * loaded shows the server's HTML or the edited version, never a mix.
 */
export function expectEditsReached(
  steps: Awaited<ReturnType<typeof editLoadedChild>>,
) {
  const serverB = 'b capture-v1 0v1'
  const mounted = (b: string, edited: string) => {
    expect([serverB, edited]).toContain(b)
    return b === serverB ? 1 : 2
  }
  const { opened, childrenEdited, captureEdited, siblingOpened } = steps
  expect(opened).toEqual({
    a: 'a capture-v1 1v1',
    b: serverB,
    effects: 1,
    recoverable: [],
  })
  expect(childrenEdited).toEqual({
    a: expect.stringMatching(/^a capture-v1 \dv2$/),
    b: childrenEdited.b,
    effects: mounted(childrenEdited.b, 'b capture-v1 0v2'),
    recoverable: [],
  })
  expect(captureEdited).toEqual({
    a: expect.stringMatching(/^a capture-v2 \dv2$/),
    b: captureEdited.b,
    effects: mounted(captureEdited.b, 'b capture-v2 0v2'),
    recoverable: [],
  })
  expect(siblingOpened).toEqual({
    a: expect.stringMatching(/^a capture-v2 \dv2$/),
    b: 'b capture-v2 1v2',
    effects: 2,
    recoverable: [],
  })
}
