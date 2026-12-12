import { isServer } from '@tanstack/router-core/isServer'
import { createNull } from './utils'
import type { AnyRouter } from './router'
import type { ParsedLocation } from './location'

export type ScrollRestorationEntry = { scrollX: number; scrollY: number }

type ScrollRestorationByElement = Record<string, ScrollRestorationEntry>

type ScrollRestorationByKey = Record<string, ScrollRestorationByElement>

export type ScrollRestorationOptions = {
  getKey?: (location: ParsedLocation) => string
  scrollBehavior?: ScrollToOptions['behavior']
}

function getSafeSessionStorage() {
  try {
    // Accessing sessionStorage itself can throw SecurityError in locked-down
    // contexts, e.g. sandboxed/opaque origins or blocked storage policies.
    return sessionStorage
  } catch {
    return
  }
}

// SessionStorage key used to store scroll positions across navigations.
export const storageKey = 'tsr-scroll-restoration-v1_3'
const safeSessionStorage = getSafeSessionStorage()

function createScrollRestorationCache() {
  try {
    return Object.setPrototypeOf(
      JSON.parse(safeSessionStorage?.getItem(storageKey) || '{}'),
      null,
    ) as ScrollRestorationByKey
  } catch {
    // ignore invalid session storage payloads
    return createNull() as ScrollRestorationByKey
  }
}

const scrollRestorationCache = /* @__PURE__ */ createScrollRestorationCache()
const scrollRestorationIdAttribute = 'data-scroll-restoration-id'

/**
 * The default `getKey` function for `useScrollRestoration`.
 * It returns the `key` from the location state or the `href` of the location.
 *
 * The `location.href` is used as a fallback to support the use case where the location state is not available like the initial render.
 */
export const defaultGetScrollRestorationKey = (location: ParsedLocation) => {
  return location.state.__TSR_key! || location.href
}

function getScrollRestorationSelector(element: Element): string {
  const attrId = element.getAttribute(scrollRestorationIdAttribute)
  if (attrId) {
    return `[${scrollRestorationIdAttribute}="${attrId}"]`
  }

  let selector = ''
  let el: any = element
  let parent: HTMLElement

  while ((parent = el.parentNode)) {
    let index = 1
    let sibling = el
    while ((sibling = sibling.previousElementSibling)) {
      index++
    }

    const part = `${el.localName}:nth-child(${index})`
    selector = selector ? `${part} > ${selector}` : part
    el = parent
  }

  return selector
}

export function getElementScrollRestorationEntry(
  router: AnyRouter,
  options: (
    | {
        id: string
        getElement?: () => Window | Element | undefined | null
      }
    | {
        id?: string
        getElement: () => Window | Element | undefined | null
      }
  ) & {
    getKey?: (location: ParsedLocation) => string
  },
): ScrollRestorationEntry | undefined {
  const getKey = options.getKey || defaultGetScrollRestorationKey
  const restoreKey = getKey(router.latestLocation)
  const entries = scrollRestorationCache[restoreKey]

  if (!entries) {
    return
  }

  if (options.id) {
    return entries[`[${scrollRestorationIdAttribute}="${options.id}"]`]
  }

  const element = options.getElement?.()
  if (!element) {
    return
  }

  return entries[
    element === window
      ? windowScrollTarget
      : getScrollRestorationSelector(element as Element)
  ]
}

let ignoreScroll = false
const windowScrollTarget = 'window'

function getElement(selector: string | (() => Element | null | undefined)) {
  try {
    return typeof selector === 'function'
      ? selector()
      : document.querySelector(selector)
  } catch {}
  return
}

function getScrollToTopElements(
  scrollToTopSelectors: NonNullable<
    AnyRouter['options']['scrollToTopSelectors']
  >,
) {
  const elements = new Set<Element>()

  for (const selector of scrollToTopSelectors) {
    if (selector === windowScrollTarget) {
      continue
    }

    const element = getElement(selector)
    if (element) {
      elements.add(element)
    }
  }

  return elements
}

export function setupScrollRestoration(router: AnyRouter, force?: boolean) {
  // Keep hash/top scrolling active even when sessionStorage is unavailable.
  const shouldSetupScrollRestoration = force ?? router.options.scrollRestoration
  const scroll = router._scroll

  if (shouldSetupScrollRestoration) {
    scroll.e = true
  }

  if (isServer ?? router.isServer) {
    return
  }

  const getKey =
    router.options.getScrollRestorationKey || defaultGetScrollRestorationKey
  const trackedScrollTargets = (scroll.t ??= new Set())

  // Snapshot the current page's tracked scroll targets before navigation or unload.
  const snapshotCurrentScrollTargets = (restoreKey: string) => {
    if (scroll.d === 1) {
      return
    }

    const keyEntry = (scrollRestorationCache[restoreKey] ||=
      {} as ScrollRestorationByElement)

    for (const target of trackedScrollTargets) {
      if (target === document) {
        keyEntry[windowScrollTarget] = { scrollX, scrollY }
      } else if ((target as Element).isConnected) {
        keyEntry[getScrollRestorationSelector(target as Element)] = {
          scrollX: (target as Element).scrollLeft,
          scrollY: (target as Element).scrollTop,
        }
      }
    }
  }

  if (shouldSetupScrollRestoration && !scroll.s) {
    scroll.s = true
    ignoreScroll = false

    history.scrollRestoration = 'manual'

    document.addEventListener(
      'scroll',
      (event) => {
        if (ignoreScroll) {
          return
        }
        trackedScrollTargets.add(event.target as Document | Element)
      },
      true,
    )
    router.subscribe('onBeforeLoad', (event) => {
      if (event.fromLocation) {
        snapshotCurrentScrollTargets(getKey(event.fromLocation))
      }
      trackedScrollTargets.clear()
    })
    addEventListener('pagehide', () => {
      // Allow native restoration on reload or a later return to this entry.
      // Reset even when entering BFCache: the cached document may be evicted.
      // Do this first so a failing getKey/snapshot cannot leave it in manual mode.
      history.scrollRestoration = 'auto'

      // Save positions for our own restoration if a new document loads.
      snapshotCurrentScrollTargets(
        getKey(
          router.stores.resolvedLocation.get() ?? router.stores.location.get(),
        ),
      )
      try {
        safeSessionStorage?.setItem(
          storageKey,
          JSON.stringify(scrollRestorationCache),
        )
      } catch {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(
            '[ts-router] Could not persist scroll restoration state to sessionStorage.',
          )
        }
      }
    })

    addEventListener('pageshow', (event) => {
      if (event.persisted) {
        // BFCache resumes the existing document without rerunning router setup.
        // Reclaim restoration so the browser and router don't both control it.
        // Fresh documents already set manual mode during setup.
        history.scrollRestoration = 'manual'
      }
    })
  }

  if (scroll.r) {
    return
  }

  scroll.r = true

  // Restore destination scroll after pending UI or the new route has rendered.
  const restoreScroll = (
    toLocation: ParsedLocation,
    pending?: boolean,
    fromLocation?: ParsedLocation,
  ) => {
    const behavior = router.options.scrollRestorationBehavior
    const scrollToTopSelectors = router.options.scrollToTopSelectors
    const shouldResetScroll = scroll.n
    const hashNavigation = scroll.h
    const wasPending = !!scroll.d
    const tx = router._tx
    const pendingRestoredTargets =
      tx && scroll.u?.[0] === tx ? scroll.u[1] : undefined
    let scrollToTopElements: Set<Element> | undefined
    if (!wasPending) {
      trackedScrollTargets.clear()
    }
    scroll.d = pending ? 1 : 0
    if (!pending) {
      scroll.u = undefined
      scroll.n = true
      scroll.h = false
    }

    if (
      typeof router.options.scrollRestoration === 'function' &&
      !router.options.scrollRestoration({ location: router.latestLocation })
    ) {
      return
    }

    const cacheKey = getKey(toLocation)
    const fromCacheKey = fromLocation && getKey(fromLocation)

    if (scroll.e && fromCacheKey && fromCacheKey !== cacheKey) {
      const fromElementEntries = scrollRestorationCache[fromCacheKey]

      if (fromElementEntries) {
        let toElementEntries = scrollRestorationCache[cacheKey]

        for (const elementSelector in fromElementEntries) {
          if (elementSelector === windowScrollTarget) {
            if (
              shouldResetScroll ||
              (wasPending && trackedScrollTargets.has(document))
            ) {
              continue
            }
          } else {
            const element = getElement(elementSelector)
            if (!element || (wasPending && trackedScrollTargets.has(element))) {
              continue
            }

            if (shouldResetScroll && scrollToTopSelectors) {
              scrollToTopElements ??=
                getScrollToTopElements(scrollToTopSelectors)
              if (scrollToTopElements.has(element)) {
                continue
              }
            }
          }

          if (!toElementEntries) {
            toElementEntries = scrollRestorationCache[cacheKey] =
              {} as ScrollRestorationByElement
          }

          toElementEntries[elementSelector] ??=
            fromElementEntries[elementSelector]!
        }
      }
    }

    const hash = toLocation.hash
    if (shouldResetScroll && !hash && scrollToTopSelectors) {
      scrollToTopElements ??= getScrollToTopElements(scrollToTopSelectors)
    }

    if (router._tx !== tx) {
      return
    }

    ignoreScroll = true

    try {
      const hashScrollIntoViewOptions =
        toLocation.state.__hashScrollIntoViewOptions ?? true
      const scrollOptions = {
        top: 0,
        left: 0,
        behavior,
      }
      const restored =
        pending && tx
          ? (pendingRestoredTargets ?? (scroll.u = [tx, new Map()])[1])
          : undefined
      let windowRestored = false

      if (shouldResetScroll) {
        const skipWindowRestore =
          hash && hashScrollIntoViewOptions && hashNavigation

        const elementEntries = scroll.e
          ? scrollRestorationCache[cacheKey]
          : undefined

        if (elementEntries) {
          const shouldRetry = (
            prev: [number, number],
            x: number,
            y: number,
            target: ScrollRestorationEntry,
          ) =>
            x === prev[0] &&
            y === prev[1] &&
            (x !== target.scrollX || y !== target.scrollY)

          for (const elementSelector in elementEntries) {
            const target = elementEntries[elementSelector]!

            if (elementSelector === windowScrollTarget) {
              if (skipWindowRestore) {
                continue
              }

              const prev = pendingRestoredTargets?.get(window)
              if (!prev || shouldRetry(prev, scrollX, scrollY, target)) {
                scrollTo({
                  top: target.scrollY,
                  left: target.scrollX,
                  behavior,
                })
                if (behavior !== 'smooth') {
                  restored?.set(window, [scrollX, scrollY])
                }
              }
              windowRestored = true
            } else {
              const element = getElement(elementSelector)
              if (element) {
                const prev = pendingRestoredTargets?.get(element)
                if (
                  prev
                    ? shouldRetry(
                        prev,
                        element.scrollLeft,
                        element.scrollTop,
                        target,
                      )
                    : !(wasPending && trackedScrollTargets.has(element))
                ) {
                  element.scrollLeft = target.scrollX
                  element.scrollTop = target.scrollY
                  restored?.set(element, [
                    element.scrollLeft,
                    element.scrollTop,
                  ])
                }
                scrollToTopElements?.delete(element)
              }
            }
          }
        }

        if (!hash) {
          if (!windowRestored && !pendingRestoredTargets?.has(window)) {
            scrollTo(scrollOptions)
            restored?.set(window, [scrollX, scrollY])
          }
          if (scrollToTopElements) {
            for (const element of scrollToTopElements) {
              if (!pendingRestoredTargets?.has(element)) {
                element.scrollTo(scrollOptions)
                restored?.set(element, [element.scrollLeft, element.scrollTop])
              }
            }
          }
        }
      }

      if (!windowRestored && hash && hashScrollIntoViewOptions) {
        const hashElement = document.getElementById(hash)
        if (hashElement) {
          hashElement.scrollIntoView(hashScrollIntoViewOptions)
        } else if (pending && shouldResetScroll) {
          const resolvedLocation = router.stores.resolvedLocation.get()
          if (
            resolvedLocation &&
            resolvedLocation.pathname !== toLocation.pathname
          ) {
            scrollTo(scrollOptions)
          }
        }
      }
    } finally {
      ignoreScroll = false
    }
  }

  scroll.p = (toLocation) => {
    try {
      restoreScroll(toLocation, true)
    } catch (error) {
      console.error(error)
    }
  }
  router.subscribe('onRendered', (event) =>
    restoreScroll(event.toLocation, false, event.fromLocation),
  )
}
