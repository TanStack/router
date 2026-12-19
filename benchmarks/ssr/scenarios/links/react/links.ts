import { afterAll, expect } from 'vitest'
import { ssrBench } from '../../../bench'
import {
  assertPreloadHtml,
  createSsrScenario,
} from '../../../../client-nav/link-performance/ssr-scenario'
import type * as App from '../../../../client-nav/link-performance/src/ssr-preload'
import type { LinkCaseId } from '../../../../client-nav/link-performance/cases'

const url = new URL('./dist/server/server.js', import.meta.url).href
const app: typeof App = await import(/* @vite-ignore */ url)
expect(app.serverEnvironment).toBe(true)

export async function freshLinks(
  id: LinkCaseId,
  variant: 'legacy' | 'future active',
) {
  const renderScenario =
    variant === 'legacy' ? app.renderScenario : app.renderFutureScenario
  const scenario = createSsrScenario({ renderScenario }, id)
  await scenario.setup()
  ssrBench(`ssr links fresh ${id} ${variant} (react)`, scenario.batch)
  afterAll(() => {
    try {
      scenario.check()
    } finally {
      scenario.teardown()
    }
  })
}

export async function loadedLinks(
  host: 'Link' | 'createLink',
  mode: 'intent' | 'plain' | 'inline' | 'hoisted',
) {
  const page = await app.createPreloadPage()
  afterAll(page.teardown)
  const expected = page.render(host, mode)
  assertPreloadHtml(expected, mode !== 'plain')
  const variant =
    mode === 'intent'
      ? 'legacy intent'
      : mode === 'plain'
        ? 'future plain'
        : `future active ${mode}`
  let html = ''
  ssrBench(
    `ssr links loaded ${host === 'Link' ? 'anchor' : 'custom'} ${variant} (react)`,
    () => {
      html = page.render(host, mode)
    },
  )
  afterAll(() => expect(html).toBe(expected))
}
