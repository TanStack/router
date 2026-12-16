import { resolve } from 'node:path'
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
const replica = Number(process.env.LINK_REPLICA ?? 0)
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
type CatalogApp = Pick<typeof App, 'serverEnvironment' | 'createCatalog'> &
  Partial<Pick<typeof Prepared, 'catalogPlan'>>
const apps = new Map<string, CatalogApp>()
for (const arm of order[replica % 4]!) {
  if (server && arm === 'prepared') {
    continue
  }
  const path = arm === 'base' || arm === 'control' ? baseline : current
  const entry = arm === 'prepared' ? 'client-preload' : side
  const url = pathToFileURL(resolve(path, entry, 'app.js'))
  url.searchParams.set('arm', arm)
  const app: CatalogApp = await import(/* @vite-ignore */ url.href)
  if (
    app.serverEnvironment !== server ||
    (arm === 'prepared' && !app.catalogPlan)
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

for (const phase of server ? ['ssr'] : ['mount', 'update', 'focus']) {
  for (const mode of ['disabled', 'intent']) {
    for (const [arm, app] of apps) {
      if (arm === 'prepared' && mode === 'disabled') {
        continue
      }
      const label = `${phase} ${mode} ${arm}`
      test(
        label,
        async ({ bench }) => {
          const policy =
            app.catalogPlan ?? (mode === 'intent' ? 'intent' : false)
          const catalog = await app.createCatalog(policy)
          try {
            if (server) {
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
              } else {
                const focus = () => target.focus()
                const blur = () => target.blur()
                await bench(label, { async: true, afterEach: blur }, focus).run(
                  options,
                )
                expect(catalog.loads).toEqual([])
                vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
                focus()
                expect(document.activeElement).toBe(target)
                await vi.advanceTimersByTimeAsync(50)
                expect(catalog.loads).toEqual(policy ? [2] : [])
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
