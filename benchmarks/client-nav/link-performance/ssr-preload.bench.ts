import { expect, test } from 'vitest'
import { samplingOptions } from './scenario'
import { assertPreloadHtml } from './ssr-scenario'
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
        assertPreloadHtml(htmlForMode)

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
