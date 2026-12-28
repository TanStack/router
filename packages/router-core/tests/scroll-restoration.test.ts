import { createMemoryHistory } from '@tanstack/history'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  getElementScrollRestorationEntry,
} from '../src'
import { createTestRouter } from './routerTestUtils'
import type { ParsedLocation } from '../src'

function createRouter(
  options: {
    scrollRestoration?: boolean
    scrollToTopSelectors?: Array<string | (() => Element | null | undefined)>
    getScrollRestorationKey?: (location: ParsedLocation) => string
  } = {},
) {
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  return createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    ...options,
  })
}

afterEach(() => {
  document.body.replaceChildren()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function getLocation(
  router: ReturnType<typeof createRouter>,
  pathname: string,
) {
  return {
    ...router.latestLocation,
    href: pathname,
    pathname,
  }
}

function emitNavigation(
  router: ReturnType<typeof createRouter>,
  type: 'onBeforeLoad' | 'onRendered',
  fromLocation: ParsedLocation,
  toLocation: ParsedLocation,
) {
  router.emit({
    type,
    fromLocation,
    toLocation,
    pathChanged: true,
    hrefChanged: true,
    hashChanged: false,
  })
}

describe('setupScrollRestoration', () => {
  test('sets up scroll restoration when scrollRestoration is true', () => {
    const windowAddEventListener = vi.spyOn(window, 'addEventListener')
    const documentAddEventListener = vi.spyOn(document, 'addEventListener')
    const previousScrollRestoration = window.history.scrollRestoration

    window.history.scrollRestoration = 'auto'

    createRouter({ scrollRestoration: true })
    expect(window.history.scrollRestoration).toBe('manual')
    expect(
      windowAddEventListener.mock.calls.some(([event]) => event === 'pagehide'),
    ).toBe(true)
    expect(
      documentAddEventListener.mock.calls.some(
        ([event, _listener, options]) => event === 'scroll' && options === true,
      ),
    ).toBe(true)

    window.history.scrollRestoration = previousScrollRestoration
  })

  test('snapshots the live position when it changed after the latest scroll event', () => {
    const element = document.createElement('div')
    element.id = 'unit-live-snapshot-element'
    document.body.append(element)
    vi.stubGlobal('scrollTo', vi.fn())

    const router = createRouter({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-live-snapshot-source')
    const destination = getLocation(router, '/unit-live-snapshot-destination')

    element.scrollTop = 80
    element.dispatchEvent(new Event('scroll', { bubbles: true }))
    element.scrollTop = 120

    emitNavigation(router, 'onBeforeLoad', source, destination)
    element.scrollTop = 0
    emitNavigation(router, 'onRendered', source, destination)

    expect(element.scrollTop).toBe(120)
  })

  test('snapshots the live window position when it changed after the latest scroll event', () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollTo', windowScrollTo)
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 80)

    const router = createRouter({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-live-window-snapshot-source')
    const destination = getLocation(
      router,
      '/unit-live-window-snapshot-destination',
    )

    document.dispatchEvent(new Event('scroll'))
    vi.stubGlobal('scrollY', 120)

    emitNavigation(router, 'onBeforeLoad', source, destination)
    emitNavigation(router, 'onRendered', source, destination)
    windowScrollTo.mockClear()

    emitNavigation(router, 'onBeforeLoad', destination, source)
    emitNavigation(router, 'onRendered', destination, source)

    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 120,
      left: 0,
      behavior: undefined,
    })
  })

  test.each([
    ['omitted', undefined],
    ['false', false],
  ] as const)(
    'does not setup scroll restoration when scrollRestoration is %s',
    (_name, scrollRestoration) => {
      const windowAddEventListener = vi.spyOn(window, 'addEventListener')
      const documentAddEventListener = vi.spyOn(document, 'addEventListener')
      const previousScrollRestoration = window.history.scrollRestoration

      window.history.scrollRestoration = 'auto'

      createRouter(scrollRestoration === undefined ? {} : { scrollRestoration })
      expect(window.history.scrollRestoration).toBe('auto')
      expect(
        windowAddEventListener.mock.calls.some(
          ([event]) => event === 'pagehide',
        ),
      ).toBe(false)
      expect(
        documentAddEventListener.mock.calls.some(
          ([event, _listener, options]) =>
            event === 'scroll' && options === true,
        ),
      ).toBe(false)

      window.history.scrollRestoration = previousScrollRestoration
    },
  )

  test('restores a configured element independently from the window', () => {
    const element = document.createElement('div')
    element.id = 'unit-restored-element'
    element.dataset.scrollRestorationId = 'unit-restored-element'
    document.body.append(element)

    const elementScrollTo = vi.fn((options: ScrollToOptions) => {
      element.scrollTop = options.top ?? element.scrollTop
    })
    element.scrollTo = elementScrollTo as typeof element.scrollTo
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollTo', windowScrollTo)

    const router = createRouter({
      scrollRestoration: true,
      scrollToTopSelectors: ['#unit-restored-element'],
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-element-source')
    const destination = getLocation(router, '/unit-element-destination')

    element.scrollTop = 80
    element.dispatchEvent(new Event('scroll', { bubbles: true }))

    emitNavigation(router, 'onBeforeLoad', source, destination)
    emitNavigation(router, 'onRendered', source, destination)
    expect(element.scrollTop).toBe(0)

    elementScrollTo.mockClear()
    windowScrollTo.mockClear()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 120)
    document.dispatchEvent(new Event('scroll'))
    emitNavigation(router, 'onBeforeLoad', destination, source)
    emitNavigation(router, 'onRendered', destination, source)

    expect(element.scrollTop).toBe(80)
    expect(elementScrollTo).not.toHaveBeenCalled()
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('resets an uncached configured element when the window restores', () => {
    const element = document.createElement('div')
    element.id = 'unit-reset-element'
    document.body.append(element)

    const elementScrollTo = vi.fn((options: ScrollToOptions) => {
      element.scrollTop = options.top ?? element.scrollTop
    })
    element.scrollTo = elementScrollTo as typeof element.scrollTo

    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 120)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const router = createRouter({
      scrollRestoration: true,
      scrollToTopSelectors: ['#unit-reset-element'],
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-window-source')
    const destination = getLocation(router, '/unit-window-destination')

    document.dispatchEvent(new Event('scroll'))
    emitNavigation(router, 'onBeforeLoad', source, destination)
    emitNavigation(router, 'onRendered', source, destination)

    elementScrollTo.mockClear()
    windowScrollTo.mockClear()
    element.scrollTop = 80

    emitNavigation(router, 'onBeforeLoad', destination, source)
    emitNavigation(router, 'onRendered', destination, source)

    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 120,
      left: 0,
      behavior: undefined,
    })
    expect(element.scrollTop).toBe(0)
    expect(elementScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('resets a configured element when its cached selector becomes stale', () => {
    const element = document.createElement('div')
    element.id = 'unit-stale-selector-element'
    element.dataset.scrollRestorationId = 'unit-stale-selector-source'
    document.body.append(element)

    const elementScrollTo = vi.fn((options: ScrollToOptions) => {
      element.scrollTop = options.top ?? element.scrollTop
    })
    element.scrollTo = elementScrollTo as typeof element.scrollTo
    vi.stubGlobal('scrollTo', vi.fn())

    const router = createRouter({
      scrollRestoration: true,
      scrollToTopSelectors: [() => element],
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-stale-selector-source')
    const destination = getLocation(router, '/unit-stale-selector-destination')

    element.scrollTop = 80
    element.dispatchEvent(new Event('scroll', { bubbles: true }))
    emitNavigation(router, 'onBeforeLoad', source, destination)
    emitNavigation(router, 'onRendered', source, destination)
    expect(element.scrollTop).toBe(0)

    element.dataset.scrollRestorationId = 'unit-stale-selector-current'
    element.scrollTop = 40
    elementScrollTo.mockClear()
    emitNavigation(router, 'onBeforeLoad', destination, source)
    emitNavigation(router, 'onRendered', destination, source)

    expect(element.scrollTop).toBe(0)
    expect(elementScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('does not resolve configured selectors for hash navigation without source entries', () => {
    const element = document.createElement('div')
    document.body.append(element)
    const getElement = vi.fn(() => element)

    const router = createRouter({
      scrollRestoration: true,
      scrollToTopSelectors: [getElement],
      getScrollRestorationKey: (location) => location.pathname,
    })
    const source = getLocation(router, '/unit-hash-source')
    const destination = {
      ...getLocation(router, '/unit-hash-destination'),
      hash: 'section',
    }

    emitNavigation(router, 'onRendered', source, destination)

    expect(getElement).not.toHaveBeenCalled()
  })

  test('does not carry a path-derived scroll offset onto a newly mounted element on forward or back navigation', () => {
    vi.stubGlobal('scrollTo', vi.fn())
    const wrapper = document.createElement('div')
    const boxA = document.createElement('div')
    wrapper.append(boxA)
    document.body.append(wrapper)

    const router = createRouter({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    const pageA = getLocation(router, '/unit-carry-forward-a')
    const pageB = getLocation(router, '/unit-carry-forward-b')

    boxA.scrollTop = 600
    boxA.dispatchEvent(new Event('scroll', { bubbles: true }))

    emitNavigation(router, 'onBeforeLoad', pageA, pageB)
    const boxB = document.createElement('div')
    boxA.replaceWith(boxB)
    emitNavigation(router, 'onRendered', pageA, pageB)

    expect(boxB.scrollTop).toBe(0)
    expect(
      getElementScrollRestorationEntry(router, {
        getElement: () => boxB,
        getKey: () => pageB.pathname,
      }),
    ).toBeUndefined()

    // Navigating back to a page whose box was previously scrolled restores its own offset, not page B's.
    boxB.scrollTop = 320
    boxB.dispatchEvent(new Event('scroll', { bubbles: true }))
    emitNavigation(router, 'onBeforeLoad', pageB, pageA)
    const boxAReturn = document.createElement('div')
    boxB.replaceWith(boxAReturn)
    emitNavigation(router, 'onRendered', pageB, pageA)

    expect(boxAReturn.scrollTop).toBe(600)

    // Back variant: an unscrolled page A stays at 0 when returning from a scrolled page B.
    const unscrolledA = getLocation(router, '/unit-carry-back-unscrolled-a')
    const scrolledB = getLocation(router, '/unit-carry-back-scrolled-b')
    const initialA = document.createElement('div')
    boxAReturn.replaceWith(initialA)

    emitNavigation(router, 'onBeforeLoad', unscrolledA, scrolledB)
    const mountedB = document.createElement('div')
    initialA.replaceWith(mountedB)
    emitNavigation(router, 'onRendered', unscrolledA, scrolledB)

    mountedB.scrollTop = 450
    mountedB.dispatchEvent(new Event('scroll', { bubbles: true }))

    emitNavigation(router, 'onBeforeLoad', scrolledB, unscrolledA)
    const remountedA = document.createElement('div')
    mountedB.replaceWith(remountedA)
    emitNavigation(router, 'onRendered', scrolledB, unscrolledA)

    expect(remountedA.scrollTop).toBe(0)
    expect(
      getElementScrollRestorationEntry(router, {
        getElement: () => remountedA,
        getKey: () => unscrolledA.pathname,
      }),
    ).toBeUndefined()
  })

  test('carries a path-derived scroll offset across navigations while the same element stays mounted', () => {
    vi.stubGlobal('scrollTo', vi.fn())
    const wrapper = document.createElement('div')
    const sharedBox = document.createElement('div')
    wrapper.append(sharedBox)
    document.body.append(wrapper)

    const router = createRouter({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    const step1 = getLocation(router, '/unit-same-element-1')
    const step2 = getLocation(router, '/unit-same-element-2')
    const step3 = getLocation(router, '/unit-same-element-3')
    const otherPage = getLocation(router, '/unit-same-element-other')

    sharedBox.scrollTop = 180
    sharedBox.dispatchEvent(new Event('scroll', { bubbles: true }))

    emitNavigation(router, 'onBeforeLoad', step1, step2)
    sharedBox.scrollTop = 0
    emitNavigation(router, 'onRendered', step1, step2)
    expect(sharedBox.scrollTop).toBe(180)

    // Multi-hop navigation without re-scrolling keeps carrying while the same element stays mounted.
    emitNavigation(router, 'onBeforeLoad', step2, step3)
    sharedBox.scrollTop = 0
    emitNavigation(router, 'onRendered', step2, step3)
    expect(sharedBox.scrollTop).toBe(180)

    // Once replaced by a newly mounted box at the same path, the carried offset stops propagating.
    emitNavigation(router, 'onBeforeLoad', step3, otherPage)
    const newBox = document.createElement('div')
    sharedBox.replaceWith(newBox)
    emitNavigation(router, 'onRendered', step3, otherPage)
    expect(newBox.scrollTop).toBe(0)
  })

  test('carries an explicit data-scroll-restoration-id offset onto a newly mounted element', () => {
    vi.stubGlobal('scrollTo', vi.fn())
    const wrapper = document.createElement('div')
    const boxA = document.createElement('div')
    boxA.dataset.scrollRestorationId = 'unit-explicit-carry-box'
    wrapper.append(boxA)
    document.body.append(wrapper)

    const router = createRouter({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    const pageA = getLocation(router, '/unit-explicit-carry-a')
    const pageB = getLocation(router, '/unit-explicit-carry-b')

    boxA.scrollTop = 220
    boxA.dispatchEvent(new Event('scroll', { bubbles: true }))

    emitNavigation(router, 'onBeforeLoad', pageA, pageB)
    const boxB = document.createElement('div')
    boxB.dataset.scrollRestorationId = 'unit-explicit-carry-box'
    boxA.replaceWith(boxB)
    emitNavigation(router, 'onRendered', pageA, pageB)

    expect(boxB.scrollTop).toBe(220)
  })
})
