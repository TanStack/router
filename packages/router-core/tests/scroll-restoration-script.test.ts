import { createMemoryHistory } from '@tanstack/history'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { getScrollRestorationScriptForRouter } from '../src/scroll-restoration-script/server'
import { BaseRootRoute, BaseRoute, storageKey } from '../src'
import { createTestRouter } from './routerTestUtils'

function createScrollRestorationRouter(getScrollRestorationKey?: () => string) {
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  return createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
    scrollRestoration: true,
    getScrollRestorationKey,
  })
}

function runScrollRestorationScript(script: string | null) {
  expect(script).toBeTruthy()
  new Function(script!)()
}

function setDocumentReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, 'readyState', {
    configurable: true,
    get: () => state,
  })
}

afterEach(() => {
  window.sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  document.body.replaceChildren()
  document.documentElement.removeAttribute('style')
  setDocumentReadyState('complete')
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getScrollRestorationScriptForRouter', () => {
  test('restores SSR scroll entries for a user supplied key', () => {
    const router = createScrollRestorationRouter(() => 'custom-key')
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'custom-key': {
          window: { scrollX: 11, scrollY: 22 },
        },
        'history-key': {
          window: { scrollX: 33, scrollY: 44 },
        },
      }),
    )

    vi.stubGlobal('scrollTo', scrollTo)

    runScrollRestorationScript(script)

    expect(scrollTo).toHaveBeenCalledWith(11, 22)
  })

  test('restores SSR scroll entries for the default history key', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 33, scrollY: 44 },
        },
        '/': {
          window: { scrollX: 11, scrollY: 22 },
        },
      }),
    )

    vi.stubGlobal('scrollTo', scrollTo)

    runScrollRestorationScript(script)

    expect(scrollTo).toHaveBeenCalledWith(33, 44)
  })

  test('ignores invalid serialized scroll storage', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(storageKey, '{')
    vi.stubGlobal('scrollTo', scrollTo)

    expect(() => runScrollRestorationScript(script)).not.toThrow()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  test('ignores malformed scroll entries and falls back to top', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 'bad', scrollY: 44 },
          '[': { scrollX: 11, scrollY: 22 },
          empty: null,
        },
      }),
    )
    vi.stubGlobal('scrollTo', scrollTo)

    expect(() => runScrollRestorationScript(script)).not.toThrow()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('ignores a malformed restoration key payload and falls back to top', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': 'not an entry object',
      }),
    )
    vi.stubGlobal('scrollTo', scrollTo)

    expect(() => runScrollRestorationScript(script)).not.toThrow()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('falls back safely when restoration key is missing from storage', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'other-key': { window: { scrollX: 1, scrollY: 2 } },
      }),
    )
    vi.stubGlobal('scrollTo', scrollTo)

    expect(() => runScrollRestorationScript(script)).not.toThrow()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('holds paint and restores window scroll progressively as streamed chunks grow document height', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollX = 0
    let currentScrollY = 0
    let maxScrollY = 0

    const scrollTo = vi.fn((x: number, y: number) => {
      currentScrollX = Math.max(0, x)
      currentScrollY = Math.min(Math.max(0, y), maxScrollY)
    })

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => currentScrollX,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal('scrollTo', scrollTo)
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 2000 },
        },
      }),
    )

    runScrollRestorationScript(script)

    // Initial chunk is shorter than target scrollY: hold paint so top-of-page does not flash.
    expect(currentScrollY).toBe(0)
    expect(document.documentElement.style.visibility).toBe('hidden')

    // First streamed chunk grows height, but still short of 2000.
    maxScrollY = 900
    const firstChunk = document.createElement('div')
    document.body.append(firstChunk)
    await Promise.resolve()

    expect(currentScrollY).toBe(900)
    expect(document.documentElement.style.visibility).toBe('hidden')

    // Deferred/Suspense chunk grows height past target 2000.
    maxScrollY = 2600
    const deferredChunk = document.createElement('div')
    document.body.append(deferredChunk)
    await Promise.resolve()

    expect(currentScrollY).toBe(2000)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)
  })

  test('preserves existing html inline styles when holding and revealing paint', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollY = 0
    let maxScrollY = 0

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => 0,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal(
      'scrollTo',
      vi.fn((_x: number, y: number) => {
        currentScrollY = Math.min(Math.max(0, y), maxScrollY)
      }),
    )
    setDocumentReadyState('loading')
    document.documentElement.setAttribute('style', 'color-scheme: dark')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 1200 },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')
    expect(document.documentElement.style.colorScheme).toBe('dark')

    maxScrollY = 1500
    document.body.append(document.createElement('section'))
    await Promise.resolve()

    expect(currentScrollY).toBe(1200)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  test('does not hold paint when saved window scroll is at top (0, 0)', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    vi.stubGlobal('scrollTo', scrollTo)
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 0 },
        },
      }),
    )

    runScrollRestorationScript(script)

    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)
  })

  test('reveals and cleans up at interactive readystate when reloaded page is shorter than saved offset', () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollY = 0
    const maxScrollY = 500

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => 0,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal(
      'scrollTo',
      vi.fn((_x: number, y: number) => {
        currentScrollY = Math.min(Math.max(0, y), maxScrollY)
      }),
    )
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 4000 },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')

    setDocumentReadyState('interactive')
    document.dispatchEvent(new Event('readystatechange'))

    expect(currentScrollY).toBe(500)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)
  })

  test('reveals immediately and stops restoring when user interacts during streaming', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollY = 0
    let maxScrollY = 0
    const scrollTo = vi.fn((_x: number, y: number) => {
      currentScrollY = Math.min(Math.max(0, y), maxScrollY)
    })

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => 0,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal('scrollTo', scrollTo)
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 2000 },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')
    scrollTo.mockClear()

    window.dispatchEvent(new Event('wheel'))
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)

    maxScrollY = 2500
    document.body.append(document.createElement('div'))
    await Promise.resolve()

    expect(scrollTo).not.toHaveBeenCalled()
  })

  test('reveals via failsafe timeout if streaming stalls, then still restores when late chunk arrives', async () => {
    vi.useFakeTimers()
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollY = 0
    let maxScrollY = 0

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => 0,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal(
      'scrollTo',
      vi.fn((_x: number, y: number) => {
        currentScrollY = Math.min(Math.max(0, y), maxScrollY)
      }),
    )
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 2000 },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')

    vi.advanceTimersByTime(2000)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)

    // Late Suspense chunk arrives while still streaming.
    maxScrollY = 2400
    document.body.append(document.createElement('div'))
    await Promise.resolve()

    expect(currentScrollY).toBe(2000)
  })

  test('restores nested scrollable elements when they stream in after early script execution', async () => {
    const router = createScrollRestorationRouter(() => 'custom-key')
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    vi.stubGlobal('scrollTo', scrollTo)
    setDocumentReadyState('loading')

    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'custom-key': {
          '[data-scroll-restoration-id="nested-list"]': {
            scrollX: 12,
            scrollY: 85,
          },
        },
      }),
    )

    runScrollRestorationScript(script)

    // No window offset saved, so paint is not held.
    expect(document.documentElement.style.visibility).toBe('')

    const nested = document.createElement('div')
    nested.setAttribute('data-scroll-restoration-id', 'nested-list')
    document.body.append(nested)
    await Promise.resolve()

    expect(nested.scrollLeft).toBe(12)
    expect(nested.scrollTop).toBe(85)

    setDocumentReadyState('interactive')
    document.dispatchEvent(new Event('readystatechange'))
  })

  test('scrolls to hash target when it streams in after early script execution', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    vi.stubGlobal('scrollTo', scrollTo)
    setDocumentReadyState('loading')
    window.history.replaceState({}, '', '/#late-section')

    runScrollRestorationScript(script)

    expect(scrollTo).not.toHaveBeenCalled()
    expect(document.documentElement.style.visibility).toBe('')

    const target = document.createElement('section')
    target.id = 'late-section'
    const scrollIntoView = vi.fn()
    target.scrollIntoView = scrollIntoView
    document.body.append(target)
    await Promise.resolve()

    expect(scrollIntoView).toHaveBeenCalledWith(true)

    setDocumentReadyState('interactive')
    document.dispatchEvent(new Event('readystatechange'))
  })

  test('ignores Object.prototype keys like toString and falls back safely to top', () => {
    const router = createScrollRestorationRouter(() => 'toString')
    const script = getScrollRestorationScriptForRouter(router)
    const scrollTo = vi.fn()

    vi.stubGlobal('scrollTo', scrollTo)
    window.sessionStorage.setItem(storageKey, '{}')

    expect(() => runScrollRestorationScript(script)).not.toThrow()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('overlapping double invocation does not snapshot visibility:hidden as the original style', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollY = 0
    let maxScrollY = 0

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => 0,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal(
      'scrollTo',
      vi.fn((_x: number, y: number) => {
        currentScrollY = Math.min(Math.max(0, y), maxScrollY)
      }),
    )
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'history-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'history-key': {
          window: { scrollX: 0, scrollY: 1800 },
        },
      }),
    )

    // Invoke twice before the document grows; the second run must tear down the
    // first run's style hold before snapshotting the original <html> style.
    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('hidden')

    maxScrollY = 2200
    document.body.append(document.createElement('div'))
    await Promise.resolve()

    expect(currentScrollY).toBe(1800)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)
    expect('__tsrScrollRestoreCleanup' in document).toBe(false)
  })

  test('holds paint and restores negative RTL window scrollX progressively during streaming', async () => {
    const router = createScrollRestorationRouter()
    const script = getScrollRestorationScriptForRouter(router)

    let currentScrollX = 0
    let minScrollX = 0

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => currentScrollX,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => 0,
    })
    vi.stubGlobal(
      'scrollTo',
      vi.fn((x: number) => {
        currentScrollX = Math.max(Math.min(0, x), minScrollX)
      }),
    )
    setDocumentReadyState('loading')

    window.history.replaceState({ __TSR_key: 'rtl-key' }, '', '/')
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'rtl-key': {
          window: { scrollX: -400, scrollY: 0 },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(currentScrollX).toBe(0)
    expect(document.documentElement.style.visibility).toBe('hidden')

    minScrollX = -200
    document.body.append(document.createElement('div'))
    await Promise.resolve()
    expect(currentScrollX).toBe(-200)
    expect(document.documentElement.style.visibility).toBe('hidden')

    minScrollX = -600
    document.body.append(document.createElement('div'))
    await Promise.resolve()

    expect(currentScrollX).toBe(-400)
    expect(document.documentElement.style.visibility).toBe('')
    expect(document.documentElement.hasAttribute('style')).toBe(false)
  })

  test('restores negative RTL nested scrollLeft progressively as container content streams in', async () => {
    const router = createScrollRestorationRouter(() => 'rtl-nested-key')
    const script = getScrollRestorationScriptForRouter(router)

    vi.stubGlobal('scrollTo', vi.fn())
    setDocumentReadyState('loading')

    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        'rtl-nested-key': {
          '[data-scroll-restoration-id="rtl-list"]': {
            scrollX: -250,
            scrollY: 0,
          },
        },
      }),
    )

    runScrollRestorationScript(script)
    expect(document.documentElement.style.visibility).toBe('')

    let currentScrollLeft = 0
    let minScrollLeft = -100
    const nested = document.createElement('div')
    nested.setAttribute('data-scroll-restoration-id', 'rtl-list')
    Object.defineProperty(nested, 'scrollLeft', {
      configurable: true,
      get: () => currentScrollLeft,
      set: (value: number) => {
        currentScrollLeft = Math.max(Math.min(0, value), minScrollLeft)
      },
    })

    // First chunk mounts the RTL container before its full horizontal width streams.
    document.body.append(nested)
    await Promise.resolve()
    expect(currentScrollLeft).toBe(-100)

    // Second chunk widens the RTL container so -250 becomes reachable.
    minScrollLeft = -400
    nested.append(document.createElement('span'))
    await Promise.resolve()
    expect(currentScrollLeft).toBe(-250)

    setDocumentReadyState('interactive')
    document.dispatchEvent(new Event('readystatechange'))
  })
})
