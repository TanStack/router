import { JSDOM } from 'jsdom'
import { LINK_COUNT, NAVIGATION_STATES, assertScenario } from './cases'
import type { LinkCaseId } from './cases'
import type { renderScenario } from './src/ssr'

export function assertPreloadHtml(html: string, matching = true) {
  const links = JSDOM.fragment(html).querySelectorAll('a')
  if (links.length !== LINK_COUNT) {
    throw new Error(`Expected ${LINK_COUNT} SSR Links, got ${links.length}`)
  }
  for (const [index, link] of links.entries()) {
    const item = `item-${index % 40}`
    const selected = matching && index % 40 === 0
    if (
      link.getAttribute('href') !== `/items/${item}` ||
      link.textContent !== item ||
      link.getAttribute('aria-current') !== (selected ? 'page' : null) ||
      link.getAttribute('data-status') !== (selected ? 'active' : null) ||
      link.className !== (selected ? 'active' : '')
    ) {
      throw new Error(`Unexpected SSR Link ${index}: ${link.outerHTML}`)
    }
  }
}

export function createSsrScenario(
  app: { renderScenario: typeof renderScenario },
  id: LinkCaseId,
) {
  let html = ''
  let state = 0
  function check() {
    const dom = new JSDOM(html)
    try {
      assertScenario(id, state, dom.window.document)
    } finally {
      dom.window.close()
    }
  }

  return {
    async setup() {
      for (const nextState of NAVIGATION_STATES) {
        state = nextState
        html = await app.renderScenario(id, state, true)
        check()
      }
    },
    async batch() {
      for (const nextState of NAVIGATION_STATES) {
        state = nextState
        html = await app.renderScenario(id, state)
      }
    },
    check,
    teardown() {
      html = ''
    },
  }
}
