import { expect, test } from 'vitest'
import { LINK_COUNT } from './cases'
import { samplingOptions } from './scenario'
import type * as App from './src/ssr-preload'

const appUrl = new URL('./dist/ssr-preload/app.js', import.meta.url).href
const app: typeof App = await import(/* @vite-ignore */ appUrl)
if (app.serverEnvironment !== true) {
  throw new Error(
    'Link preload benchmarks must use the production server build',
  )
}

for (const host of ['Link', 'createLink'] as const) {
  for (const mode of [
    false,
    'intent',
    'disabled',
    'inline',
    'hoisted',
  ] as const) {
    const label =
      mode === false || mode === 'intent'
        ? host
        : host === 'Link'
          ? 'future Link'
          : 'future custom host'
    test(`${label} preload=${mode}`, async ({ bench }) => {
      const page = await app.createPreloadPage()
      try {
        const htmlForMode = page.render(host, mode)
        const anchors = htmlForMode.match(/<a [^>]*>/g) ?? []
        expect(anchors).toHaveLength(LINK_COUNT)
        for (const [index, anchor] of anchors.entries()) {
          const id = index % 40
          expect(anchor).toContain(`href="/items/item-${id}"`)
          for (const attribute of [
            'aria-current="page"',
            'class="active"',
            'data-status="active"',
          ]) {
            expect(anchor.includes(attribute)).toBe(id === 0)
          }
        }

        let html = ''
        await bench(`SSR ${label}: preload=${mode}`, () => {
          html = page.render(host, mode)
        }).run(samplingOptions)
        expect(html).toBe(htmlForMode)
      } finally {
        page.teardown()
      }
    })
  }
}
