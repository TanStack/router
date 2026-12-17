import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { beforeAll, expect, test, vi } from 'vitest'
import type * as App from './src/client'
import type * as Prepared from './src/client-preload'

const server = typeof document === 'undefined'
const side = server ? 'ssr' : 'client'
const current = resolve(import.meta.dirname, 'dist')
const baseline = process.env.LINK_BASELINE!
const prior = !server && process.env.LINK_PRIOR
const replica = Number(process.env.LINK_REPLICA ?? 0)
const textOnly = process.env.LINK_TEXT === '1'
// Balance both position and immediate predecessor over four fresh processes.
const order = [
  ['base', 'current', 'prepared', 'control'],
  ['current', 'control', 'base', 'prepared'],
  ['control', 'prepared', 'current', 'base'],
  ['prepared', 'base', 'control', 'current'],
] as const
const options = {
  warmupIterations: 100,
  warmupTime: 1000,
  time: 1000,
  throws: true,
}
const hrefs = Array.from({ length: 10 }, (_, i) => `/product?item=${i + 1}`)
type CatalogApp =
  | Pick<typeof App, 'serverEnvironment' | 'createCatalog'>
  | Pick<
      typeof Prepared,
      'serverEnvironment' | 'createCatalog' | 'catalogPlan' | 'inlinePlan'
    >
const apps = new Map<string, CatalogApp>()
for (const arm of order[replica % 4]!) {
  const previous = arm === 'current' && prior
  const path =
    arm === 'base' || arm === 'control' ? baseline : previous || current
  const entry =
    !server && (arm === 'prepared' || previous) ? 'client-preload' : side
  const url = pathToFileURL(resolve(path, entry, 'app.js'))
  if (
    createRequire(url).resolve('react') !==
    createRequire(import.meta.url).resolve('react')
  ) {
    throw new Error(
      'Stage all catalog builds under the same React installation',
    )
  }
  url.searchParams.set('arm', arm)
  const app: CatalogApp = await import(/* @vite-ignore */ url.href)
  if (
    app.serverEnvironment !== server ||
    (entry === 'client-preload') !== 'catalogPlan' in app ||
    ('catalogPlan' in app && (!app.catalogPlan || !app.inlinePlan))
  ) {
    throw new Error(`Wrong production build for ${url}`)
  }
  apps.set(arm, app)
}
if (
  new Set([...apps.values()].map((app) => app.createCatalog)).size !== apps.size
) {
  throw new Error('Expected independent production module graphs')
}
let expectedHtml: string | undefined

// Warm the shared renderer with every graph before timing the first one.
// Otherwise even identical builds consistently mount faster in first position.
if (!server) {
  beforeAll(async () => {
    const el = document.body.appendChild(document.createElement('div'))
    const root = createRoot(el)
    for (const app of apps.values()) {
      const catalog = await app.createCatalog(false)
      for (let i = 0; i < 100; i++) {
        flushSync(() => root.render(catalog.page()))
        flushSync(() => root.render(null))
      }
      catalog.destroy()
    }
    root.unmount()
    el.remove()
  })
}

for (const phase of server
  ? ['ssr']
  : ['mount', 'update', 'churn', 'focus', 'cancel']) {
  for (const mode of ['disabled', 'intent']) {
    for (const [arm, app] of apps) {
      const candidateControl =
        arm === 'prepared' && (server || mode === 'disabled')
      const inline =
        phase === 'update' &&
        mode === 'intent' &&
        'inlinePlan' in app &&
        process.env.LINK_INLINE === '1'
      const name =
        prior && arm === 'current'
          ? inline
            ? 'prior-inline'
            : 'prior'
          : candidateControl
            ? 'candidate-control'
            : inline
              ? 'inline'
              : arm
      const label = `${phase} ${mode} ${name}${textOnly ? ' text' : ''}`
      test(
        label,
        async ({ bench }) => {
          const enabled = mode === 'intent'
          const catalog =
            'catalogPlan' in app
              ? await app.createCatalog(
                  enabled && (inline ? app.inlinePlan : app.catalogPlan),
                  textOnly,
                )
              : await app.createCatalog(enabled && 'intent', textOnly)
          try {
            if (server) {
              expect(renderToString(catalog.page(false, 5))).toContain(
                'Product 15',
              )
              let html = ''
              const run = () => {
                html = renderToString(catalog.page())
              }
              run()
              expect(
                Array.from(
                  html.matchAll(/href="([^"]+)"/g),
                  (match) => match[1],
                ),
              ).toEqual(hrefs)
              expectedHtml ??= html
              await bench(label, run).run(options)
              expect(html).toBe(expectedHtml)
              return
            }

            const el = document.body.appendChild(document.createElement('div'))
            const root = createRoot(el)
            const mount = () => flushSync(() => root.render(catalog.page()))
            const clear = () => flushSync(() => root.render(null))
            const update = () =>
              flushSync(() => root.render(catalog.page(true)))
            try {
              flushSync(() => root.render(catalog.page(false, 5)))
              expect(el.lastElementChild?.lastElementChild?.textContent).toBe(
                'Product 15',
              )
              clear()
              mount()
              const anchors = [...el.querySelectorAll('a')]
              expect(anchors.map((a) => a.getAttribute('href'))).toEqual(hrefs)
              expectedHtml ??= el.innerHTML
              expect(el.innerHTML).toBe(expectedHtml)
              const target = anchors[1]!
              if (phase === 'mount') {
                clear()
                await bench(
                  label,
                  { async: true, afterEach: clear },
                  mount,
                ).run(options)
              } else if (phase === 'update') {
                update()
                expect(target.textContent).toBe('Product 2 on sale')
                mount()
                await bench(
                  label,
                  { async: true, afterEach: mount },
                  update,
                ).run(options)
                expect(anchors.every((anchor) => anchor.isConnected)).toBe(true)
                expect(el.innerHTML).toBe(expectedHtml)
                vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
                target.focus()
                await vi.advanceTimersByTimeAsync(25)
                update()
                await vi.advanceTimersByTimeAsync(25)
                expect(catalog.loads).toEqual(enabled ? [2] : [])
                target.blur()
              } else if (phase === 'churn') {
                const shift = () =>
                  flushSync(() => root.render(catalog.page(false, 5)))
                shift()
                expect(anchors.filter((a) => a.isConnected)).toEqual(
                  anchors.slice(5),
                )
                expect(
                  [...el.querySelectorAll('a')].map((a) =>
                    a.getAttribute('href'),
                  ),
                ).toEqual(hrefs.map((_, i) => `/product?item=${i + 6}`))
                mount()
                await bench(
                  label,
                  { async: true, afterEach: mount },
                  shift,
                ).run(options)
                expect(el.innerHTML).toBe(expectedHtml)
              } else {
                const focus = () => target.focus()
                const blur = () => target.blur()
                const cancel = phase === 'cancel'
                await bench(
                  label,
                  cancel
                    ? { async: true, beforeEach: focus }
                    : { async: true, afterEach: blur },
                  cancel ? blur : focus,
                ).run(options)
                expect(catalog.loads).toEqual([])
                vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
                focus()
                expect(document.activeElement).toBe(target)
                blur()
                await vi.advanceTimersByTimeAsync(50)
                expect(catalog.loads).toEqual([])
                focus()
                await vi.advanceTimersByTimeAsync(49)
                expect(catalog.loads).toEqual([])
                await vi.advanceTimersByTimeAsync(1)
                expect(catalog.loads).toEqual(enabled ? [2] : [])
                blur()
              }
            } finally {
              vi.useRealTimers()
              root.unmount()
              el.remove()
            }
          } finally {
            catalog.destroy()
          }
        },
        60_000,
      )
    }
  }
}
