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
  for (const mode of [false, 'intent', 'inline', 'hoisted'] as const) {
    test(`${host} preload=${mode}`, async ({ bench }) => {
      const page = await app.createPreloadPage()
      try {
        const expected = page.render('Link', false)
        const anchors = expected.match(/<a [^>]*href="\/items\/item-\d+"/g)
        expect(anchors).toHaveLength(LINK_COUNT)
        expect(page.render(host, mode)).toBe(expected)

        let html = ''
        await bench(`SSR ${host}: preload=${mode}`, () => {
          html = page.render(host, mode)
        }).run(samplingOptions)
        expect(html).toBe(expected)
      } finally {
        page.teardown()
      }
    })
  }
}
