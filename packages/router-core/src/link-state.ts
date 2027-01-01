import { isServer } from '@tanstack/router-core/isServer'
import { removeTrailingSlash } from './path'
import { getShownLocation } from './router'
import { deepEqual, getUrlScheme, isDangerousProtocol } from './utils'
import type { LinkOptionsProps } from './link'
import type { ParsedLocation } from './location'
import type { AnyRouter } from './router'

/**
 * What a link shows. Without an active state its `href` leaves the app, or the
 * link is blocked and has none.
 */
export type LinkState = [
  href: string | undefined,
  isActive?: boolean,
  /** Where it leads within the app. The `href` can show another URL. */
  destination?: string,
]

/**
 * What links show until they are hydrated: the location that the server has
 * rendered the document for. The server never knows a hash.
 */
export function getDocumentLocation(router: AnyRouter): ParsedLocation {
  const location = router._document ?? router.stores.location.get()
  return (router._document = location.hash
    ? { ...location, hash: '' }
    : location)
}

/**
 * Derives what a link shows while its route presents `location`. An unchanged
 * result keeps its identity: a navigation that leaves the link as it was has
 * nothing to update.
 */
export function getLinkState(
  router: AnyRouter,
  // The copy of the options that the link owns.
  dest: Parameters<AnyRouter['buildLocation']>[0],
  {
    to,
    disabled,
    activeOptions,
  }: { to?: unknown } & Pick<LinkOptionsProps, 'disabled' | 'activeOptions'>,
  location: ParsedLocation,
  previous?: LinkState,
): LinkState {
  let href = typeof to === 'string' && getUrlScheme(to) ? to : undefined
  // Only a URL that the router did not format itself can be dangerous.
  let foreign = !!href
  if (!(isServer ?? router.isServer)) {
    dest._built ||= []
  }
  const next = foreign ? undefined : router.buildLocation(dest)
  if (next && !disabled) {
    const { external, publicHref } = getShownLocation(next)
    // A rewritten external URL must bypass history's relative-path formatting.
    href = external ? publicHref : router.history.createHref(publicHref) || '/'
    foreign = external || href !== publicHref
  }
  if (foreign && isDangerousProtocol(href!, router.protocolAllowlist)) {
    if (process.env.NODE_ENV !== 'production') {
      // Once, not again for every navigation.
      if (!previous || previous[0 /* href */]) {
        console.warn(`Blocked Link with dangerous protocol: ${href}`)
      }
    }
    href = undefined
  }

  let isActive: boolean | undefined
  // A disabled link has no `href`, but it can be active.
  if (next && (disabled || (href && !getUrlScheme(href)))) {
    const exact = activeOptions?.exact
    const current = removeTrailingSlash(location.pathname, router.basepath)
    const target = removeTrailingSlash(next.pathname, router.basepath)
    isActive =
      (exact
        ? current === target
        : // A parent path is active too, but only at a segment boundary.
          current.startsWith(target) &&
          (current.length === target.length ||
            current[target.length] === '/')) &&
      (!activeOptions?.includeHash || location.hash === next.hash) &&
      (!(activeOptions?.includeSearch ?? true) ||
        deepEqual(
          location.search,
          next.search,
          !exact,
          activeOptions?.explicitUndefined,
        ))
  }

  const destination = next?.href
  return previous &&
    previous[0 /* href */] === href &&
    previous[1 /* isActive */] === isActive &&
    previous[2 /* destination */] === destination
    ? previous
    : [href, isActive, destination]
}
