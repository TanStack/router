import { isServer } from '@tanstack/router-core/isServer'
import type { AnyRouter } from './router'
import type { ParsedLocation } from './location'

export type ScrollRestorationEntry = { scrollX: number; scrollY: number }

// The window is `self` in this file: native apps run it without a `window`.
type ScrollTarget = Window | Element

/** Positions by location key, then by selector (`window` for the window). */
type ScrollRestorationCache = Record<
  string,
  Record<string, ScrollRestorationEntry>
>

export type ScrollRestorationOptions = {
  getKey?: (location: ParsedLocation) => string
  scrollBehavior?: ScrollToOptions['behavior']
}

// SessionStorage key used to store scroll positions across navigations.
export const storageKey = 'tsr-scroll-restoration-v1_3'

// Runs while this module loads, so it cannot use imports: they can be part of a
// cycle and not be there yet.
function readCache(): ScrollRestorationCache {
  let stored
  try {
    // Accessing sessionStorage itself can throw SecurityError in locked-down
    // contexts, e.g. sandboxed/opaque origins or blocked storage policies.
    stored = JSON.parse(sessionStorage.getItem(storageKey)!)
  } catch {
    // ignore invalid session storage payloads
  }
  // Without a prototype, a key like `__proto__` is only data.
  return { __proto__: null, ...stored }
}

const cache = /* @__PURE__ */ readCache()
const idAttribute = 'data-scroll-restoration-id'

/**
 * The default `getKey` function for `useScrollRestoration`.
 * It returns the `key` from the location state or the `href` of the location.
 *
 * The `location.href` is used as a fallback to support the use case where the location state is not available like the initial render.
 */
export const defaultGetScrollRestorationKey = (location: ParsedLocation) => {
  return location.state.__TSR_key! || location.href
}

function getSelector(target: ScrollTarget) {
  if (target === self) {
    return 'window'
  }

  let element = target as Element
  const id = element.getAttribute(idAttribute)
  if (id) {
    return `[${idAttribute}="${id}"]`
  }

  let selector = ''
  let parent: ParentNode | null
  while ((parent = element.parentNode)) {
    let position = 1
    let sibling: Element | null = element
    while ((sibling = sibling.previousElementSibling)) {
      position++
    }
    selector = `${element.localName}:nth-child(${position})${selector && ' > '}${selector}`
    element = parent as Element
  }
  return selector
}

function getTarget(
  selector: string | (() => ScrollTarget | null | undefined),
): ScrollTarget | null | undefined {
  try {
    return typeof selector === 'function'
      ? selector()
      : selector === 'window'
        ? self
        : document.querySelector(selector)
  } catch {
    return
  }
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
  const entries = cache[getKey(router.latestLocation)]

  if (options.id) {
    return entries?.[`[${idAttribute}="${options.id}"]`]
  }

  const target = entries && options.getElement?.()
  return target ? entries[getSelector(target)] : undefined
}

export function setupScrollRestoration(router: AnyRouter, force?: boolean) {
  if (isServer ?? router.isServer) {
    return
  }

  const state = router._scroll
  const getKey = (location: ParsedLocation) =>
    (router.options.getScrollRestorationKey || defaultGetScrollRestorationKey)(
      location,
    )

  if ((force ?? router.options.scrollRestoration) && !state.s) {
    const scrolled = (state.s = new Set())

    // Save the live positions of what was scrolled on the page on screen.
    const save = (location: ParsedLocation | undefined) => {
      if (location) {
        const entries = (cache[getKey(location)] ||= {})
        for (const target of scrolled) {
          // What replaces the page on screen moves it.
          if (state.p !== false && (target === self || target.isConnected)) {
            const { scrollX = target.scrollLeft, scrollY = target.scrollTop } =
              target
            entries[getSelector(target)] = { scrollX, scrollY }
          }
        }
        scrolled.clear()
      }
    }

    history.scrollRestoration = 'manual'

    document.addEventListener(
      'scroll',
      ({ target }) => {
        scrolled.add(target === document ? self : target)
      },
      true,
    )
    let mounted: ParsedLocation | undefined
    router.subscribe('onBeforeLoad', ({ fromLocation }) => {
      // A page that navigates while it mounts, like `<Navigate>` does, was never
      // in its position. This load still starts from the page before.
      if (mounted && mounted.href !== fromLocation?.href) {
        state.p = false
      }
      save(fromLocation)
    })
    router.subscribe('onLoad', ({ fromLocation, toLocation }) => {
      // The page can be scrolled until the next one replaces it.
      save(fromLocation)
      mounted = toLocation
    })
    addEventListener('pagehide', () => {
      // Allow native restoration on reload or a later return to this entry.
      // Reset even when entering BFCache: the cached document may be evicted.
      // Do this first so a failing getKey/snapshot cannot leave it in manual mode.
      history.scrollRestoration = 'auto'

      // Save positions for our own restoration if a new document loads.
      save(router.stores.resolvedLocation.get() ?? router.stores.location.get())
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(cache))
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

  if (state.r) {
    return
  }
  state.r = true

  // Move to the position of the destination after it has rendered.
  router.subscribe(
    'onRendered',
    ({ fromLocation, toLocation, hrefChanged }) => {
      const { n: next, p: previousPage } = state
      const keep = next?.resetScroll === false
      const key = getKey(toLocation)
      const previousKey = fromLocation && getKey(fromLocation)
      const navigated =
        hrefChanged || previousKey !== key || previousPage === ''
      state.n = undefined
      state.p =
        '' + router.stores.matches.get().map((d) => d.status + d._notFound)

      // A reload of the page on screen, like `invalidate()`, moves nothing. It
      // does when the page itself only appears now, after an error or pending UI.
      // The browser has already moved a page that is hydrated.
      if (
        !navigated &&
        (previousPage === state.p ||
          (previousPage === undefined && router.ssr && !next))
      ) {
        return
      }

      // The page before was longer: what the browser has moved is not scrolled.
      state.s?.clear()

      const {
        scrollRestoration,
        scrollRestorationBehavior: behavior,
        scrollToTopSelectors = [],
      } = router.options
      if (
        typeof scrollRestoration === 'function' &&
        !scrollRestoration({ location: router.latestLocation })
      ) {
        return
      }

      const { hash } = toLocation
      const positions: ScrollRestorationCache = state.s ? cache : {}
      const previous = positions[previousKey!]
      const entries = (positions[key] ||= {})
      // On the way back, the saved position of the window wins over the hash.
      const showHash =
        hash &&
        (next || !entries.window) &&
        (next?.hashScrollIntoView ??
          toLocation.state.__hashScrollIntoViewOptions ??
          true)
      // What scrolls the page. It starts at the top without a saved position.
      const tops = new Set(
        keep || !navigated
          ? undefined
          : [
              self,
              ...(hash && !previous ? [] : scrollToTopSelectors.map(getTarget)),
            ],
      )

      for (const selector in { ...previous, ...entries }) {
        const target = getTarget(selector)
        if (target && (entries[selector] || !tops.has(target))) {
          // Everything else that both pages show keeps its position.
          const { scrollX: left, scrollY: top } = (entries[selector] ||=
            previous![selector]!)
          tops.delete(target)
          if (!keep) {
            if (target !== self) {
              ;(target as Element).scrollLeft = left
              ;(target as Element).scrollTop = top
            } else if (!showHash) {
              scrollTo({ top, left, behavior })
            }
          }
        }
      }

      if (showHash) {
        document.getElementById(hash)?.scrollIntoView(showHash)
      } else if (!hash) {
        for (const target of tops) {
          target?.scrollTo({ top: 0, left: 0, behavior })
        }
      }
    },
  )
}
