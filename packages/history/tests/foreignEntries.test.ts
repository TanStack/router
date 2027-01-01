import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createBrowserHistory } from '../src'
import type { HistoryAction, RouterHistory } from '../src'

let history: RouterHistory
const actions: Array<unknown> = []

const start = () => {
  history = createBrowserHistory()
  history.subscribe(({ action }) => actions.push(action))
}

const push = (path: string) => {
  history.push(path)
  history.flush()
}

/** Runs `act` and waits until the browser shows another entry. */
const traverse = (act: () => void) =>
  new Promise((resolve) => {
    window.addEventListener('popstate', resolve, { once: true })
    act()
  })
const goBack = () => traverse(() => window.history.back())

/** Keeps every page and records what it has been asked. */
const keepPage = () => {
  const asked: Array<HistoryAction> = []
  const unblock = history.block({
    enableBeforeUnload: false,
    blockerFn: ({ action }) => {
      asked.push(action)
      return true
    },
  })
  return { asked, unblock }
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  actions.length = 0
})

afterEach(() => {
  history.destroy()
})

test.each([
  ['without an index', { color: 'blue' }, false],
  ['of another router', { key: 'other-router', idx: 4 }, false],
  ['with an index', { color: 'blue', __TSR_index: 7 }, true],
])(
  'keeps the state of other code on the first entry: %s',
  async (_name, state, canGoBack) => {
    window.history.replaceState(state, '', '/start')
    start()
    expect(history.canGoBack()).toBe(canGoBack)
    expect(window.history.state).toMatchObject(state)
    expect(history.location.state).toMatchObject(state)

    push('/about')
    await goBack()
    expect(actions).toEqual([{ type: 'PUSH' }, { type: 'BACK' }])
    expect(history.location.href).toBe('/start')
    expect(history.location.state).toMatchObject(state)
  },
)

test('counts from a first entry whose index is no number', () => {
  window.history.replaceState(
    { key: 'a', __TSR_key: 'a', __TSR_index: NaN },
    '',
    '/start',
  )
  start()
  push('/about')
  expect(window.history.state.__TSR_index).toBe(1)
})

test.each(['replaceState', 'pushState'] as const)(
  'can still go back when the router replaces an entry of %s without an index',
  (method) => {
    start()
    push('/list')
    window.history[method]({ modal: true }, '', '/list')
    history.replace('/list?page=2')
    history.flush()
    expect(history.canGoBack()).toBe(true)

    // The page is reloaded.
    history.destroy()
    start()
    expect(history.canGoBack()).toBe(true)
  },
)

test.each(['replaceState', 'pushState'] as const)(
  'keeps counting after other code has called %s without an index',
  async (method) => {
    start()
    push('/callback?code=1')
    // Libraries for a login remove their parameters from the URL like this.
    window.history[method]({}, document.title, '/account')
    push('/form')
    actions.length = 0

    const { asked, unblock } = keepPage()
    await goBack()
    // The browser returns.
    await traverse(() => {})
    expect(asked).toEqual(['BACK'])
    expect(window.location.pathname).toBe('/form')

    unblock()
    await goBack()
    expect(history.location.href).toBe('/account')
    expect(actions).toEqual([{ type: 'BACK' }])
  },
)

test('does not reload a page that is kept when no entry has an index', async () => {
  // A link to a fragment, followed before the page is hydrated.
  await traverse(() => {
    window.location.hash = 'details'
  })
  start()
  const { asked } = keepPage()
  const nativeGo = vi.spyOn(window.history, 'go')
  await goBack()
  expect(asked).toHaveLength(1)
  // `go(0)` would reload.
  expect(nativeGo).not.toHaveBeenCalled()
  nativeGo.mockRestore()
})
