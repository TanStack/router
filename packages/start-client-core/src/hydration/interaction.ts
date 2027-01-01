import {
  hydrateCopyAttribute,
  hydrateInteractionEventsAttribute,
  hydrateWhenAttribute,
} from './constants'
import {
  createDeferred,
  getMarkerGate,
  resolveHydrationMarker,
} from './runtime'
import type {
  HydrationInteractionEvents,
  HydrationPrefetchStrategy,
} from './types'

export type InteractionHydrationOptions = {
  events?: HydrationInteractionEvents
}

const defaultInteractionEvents = [
  'pointerenter',
  'focusin',
  'pointerdown',
  'click',
] as const
const supportedInteractionEvents = [
  'auxclick',
  'click',
  'contextmenu',
  'dblclick',
  'focusin',
  'keydown',
  'keyup',
  'mousedown',
  'mouseenter',
  'mouseover',
  'mouseup',
  'pointerdown',
  'pointerenter',
  'pointerover',
  'pointerup',
] as const
const interactionType = 'interaction'
const markerSelector = `[${hydrateWhenAttribute}]`
const pendingSelector = `${markerSelector}:not([${hydrateWhenAttribute}="never"])`

/** Events made by `deliverEvent`. They don't start or end a press. */
const deliveredEvents = new WeakSet<Event>()

let press: ReturnType<typeof createDeferred> | undefined

/**
 * Pending while the user presses something. The browser sends no click if the
 * pressed element gets replaced before.
 */
export function getPress() {
  return press?.promise
}

/** Boundaries around `target` that will still hydrate, outermost first. */
function getPendingMarkers(target: Element) {
  let markers: Array<Element> = []
  let marker = target.closest(markerSelector)
  while (marker) {
    // Nothing inside `never()` hydrates, but the boundaries around it do.
    markers = marker.matches(pendingSelector) ? [marker, ...markers] : []
    marker = marker.parentElement!.closest(markerSelector)
  }
  return markers
}

function isIntent(marker: Element, eventType: string) {
  const when = marker.getAttribute(hydrateWhenAttribute)
  const isClick = eventType === 'click'
  if (when !== interactionType) {
    // The `when` function hasn't run yet, so any strategy is possible.
    return when === 'dynamic' && isClick
  }

  const attr = marker.getAttribute(hydrateInteractionEventsAttribute)
  const events: ReadonlyArray<string> =
    attr === null ? defaultInteractionEvents : attr.split(' ')
  return (
    events.includes(eventType) ||
    // The boundary is open, but its children are still loading.
    (isClick && getMarkerGate(marker)?.resolved)
  )
}

/**
 * Only the browser can handle these. A delivered cmd+click opens the link in
 * the same tab in Safari.
 */
function opensLinkElsewhere(event: Event, target: Element) {
  const { altKey, button, ctrlKey, metaKey, shiftKey } = event as MouseEvent
  return (
    event.type.endsWith('click') &&
    (altKey || button || ctrlKey || metaKey || shiftKey) &&
    target.closest('a[href]')
  )
}

/** The static copy of the server HTML, which hydration replaces. */
export function getCopy(marker: Element) {
  const child = marker.firstElementChild
  return child?.hasAttribute(hydrateCopyAttribute) ? child : undefined
}

/**
 * Dispatches a copy of `event` as soon as all boundaries around its target are
 * hydrated. `path` leads from `target` to an element that isn't rendered yet.
 * `focused` is the element that had the focus when the user clicked it.
 */
function deliverEvent(
  event: Event,
  target: Element,
  path: Array<number>,
  focused: Element | false,
) {
  const markers = getPendingMarkers(target)
  const marker = markers[0]
  if (!marker) {
    if (
      focused &&
      focused !== target &&
      document.activeElement === document.body
    ) {
      // The focus was lost with the replaced element
      ;(target as HTMLElement).focus()
      if (event.type === 'focusin') {
        return
      }
    }
    const delivered = new (event.constructor as typeof Event)(event.type, event)
    deliveredEvents.add(delivered)
    target.dispatchEvent(delivered)
    return
  }

  const pathFromMarker = [...path]
  for (let node = target; node !== marker; node = node.parentElement!) {
    if (!node.hasAttribute(hydrateCopyAttribute)) {
      pathFromMarker.unshift(
        Array.prototype.indexOf.call(node.parentElement!.children, node),
      )
    }
  }

  new MutationObserver((_, observer) => {
    if (marker.matches(pendingSelector)) {
      return
    }
    observer.disconnect()

    // Hydration in place keeps the target. Otherwise the element at the same
    // place takes over, unless a nested boundary has to hydrate first.
    let element: Element | undefined = target
    let rest = path
    if (!target.isConnected) {
      element = marker
      rest = pathFromMarker
    }
    while (element && rest.length && !element.matches(pendingSelector)) {
      element = (getCopy(element) ?? element).children[rest.shift()!]
    }
    deliverEvent(event, element ?? marker, rest, focused)
  }).observe(marker, { attributeFilter: [hydrateWhenAttribute] })

  markers.forEach(resolveHydrationMarker)
}

function onIntent(event: Event) {
  if (deliveredEvents.has(event)) {
    return
  }

  if (event.type === 'pointerdown') {
    press = createDeferred()
    // Scrolling, dragging or a long press ends without a click
    setTimeout(press.resolve, 500)
  } else if (event.type === 'click') {
    press?.resolve()
  }

  const target = event.target
  if (!(target instanceof Element)) {
    return
  }

  const markers = getPendingMarkers(target)
  if (!markers.some((marker) => isIntent(marker, event.type))) {
    return
  }

  if (!event.bubbles || opensLinkElsewhere(event, target)) {
    markers.forEach(resolveHydrationMarker)
    return
  }

  event.stopImmediatePropagation()
  // Delivering a click also runs its default action. Focus and typed text
  // can't be delivered later, so they must not wait.
  if (/click|menu/.test(event.type)) {
    event.preventDefault()
  }
  deliverEvent(event, target, [], target === document.activeElement && target)
}

function listen(eventName: string, listener: (event: Event) => void) {
  // `window` comes before all other listeners, such as React's on `document`.
  // But browsers don't dispatch enter events for a listener on `window`.
  const target = eventName.endsWith('enter') ? document : window
  target.addEventListener(eventName, listener, true)
  return () => target.removeEventListener(eventName, listener, true)
}

/**
 * Opens `interaction()` boundaries and delivers their events once hydrated.
 * Must run before the first boundary hydrates.
 */
export function listenForHydrationIntent() {
  supportedInteractionEvents.forEach((eventName) => {
    listen(eventName, onIntent)
  })
}

/* @__NO_SIDE_EFFECTS__ */
export function interaction(
  options: InteractionHydrationOptions = {},
): HydrationPrefetchStrategy<typeof interactionType> {
  const events: ReadonlyArray<string> =
    typeof options.events === 'string'
      ? [options.events]
      : (options.events ?? defaultInteractionEvents)
  const eventKey = events.join(' ')

  return {
    _t: interactionType,
    _s: ({ element, gate, prefetch }) => {
      if (!element) return

      // The pointer or the focus can be inside before the page hydrates
      if (
        (/enter|over/.test(eventKey) && element.matches(':hover')) ||
        (/focus/.test(eventKey) && element.matches(':focus-within'))
      ) {
        const callback = prefetch ?? gate!.resolve
        callback()
      }
      if (!prefetch) {
        return
      }

      const onEvent = (event: Event) => {
        if (event.target instanceof Node && element.contains(event.target)) {
          prefetch()
        }
      }
      const cleanups = events.map((eventName) => listen(eventName, onEvent))
      return () => cleanups.forEach((cleanup) => cleanup())
    },
    _a: () =>
      options.events === undefined
        ? undefined
        : {
            [hydrateInteractionEventsAttribute]: eventKey,
          },
  }
}
