// While the public API was clearly inspired by the "history" npm package,
// This implementation attempts to be more lightweight by
// making assumptions about the way TanStack Router works

export interface NavigateOptions {
  ignoreBlocker?: boolean
}

type SubscriberHistoryAction =
  | {
      type: Exclude<HistoryAction, 'GO'>
    }
  | {
      type: 'GO'
      index: number
    }

type SubscriberArgs = {
  location: HistoryLocation
  action: SubscriberHistoryAction
}

export interface RouterHistory {
  location: HistoryLocation
  length: number
  subscribers: Set<(opts: SubscriberArgs) => void>
  subscribe: (cb: (opts: SubscriberArgs) => void) => () => void
  push: (path: string, state?: any, navigateOpts?: NavigateOptions) => void
  replace: (path: string, state?: any, navigateOpts?: NavigateOptions) => void
  go: (index: number, navigateOpts?: NavigateOptions) => void
  back: (navigateOpts?: NavigateOptions) => void
  forward: (navigateOpts?: NavigateOptions) => void
  canGoBack: () => boolean
  createHref: (href: string) => string
  block: (blocker: NavigationBlocker) => () => void
  flush: () => void
  destroy: () => void
  notify: (action: SubscriberHistoryAction) => void
  _getBlockers: () => Array<NavigationBlocker>
  _ignoreSubscribers?: boolean
  _ignoreNextBeforeUnload?: (href: string) => void
}

export interface HistoryLocation extends ParsedPath {
  state: ParsedHistoryState
}

export interface ParsedPath {
  href: string
  pathname: string
  search: string
  hash: string
}

export interface HistoryState {}

export type ParsedHistoryState = HistoryState & {
  key?: string // TODO: Remove in v2 - use __TSR_key instead
  __TSR_key?: string
  __TSR_index: number
}

type ShouldAllowNavigation = any

export type HistoryAction = 'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO'

export type BlockerFnArgs = {
  currentLocation: HistoryLocation
  nextLocation: HistoryLocation
  action: HistoryAction
}

export type BlockerFn = (
  args: BlockerFnArgs,
) => Promise<ShouldAllowNavigation> | ShouldAllowNavigation

export type NavigationBlocker = {
  blockerFn: BlockerFn
  enableBeforeUnload?: (() => boolean) | boolean
}

const stateIndexKey = '__TSR_index'
const popStateEvent = 'popstate'
const beforeUnloadEvent = 'beforeunload'

/**
 * Turn protocol-relative inputs such as "//evil.example" into paths
 * such as "/evil.example", keeping navigation on the current origin.
 *
 * For HTTP(S) URLs, WHATWG parsing ignores leading C0 controls and spaces,
 * removes tabs/newlines, and treats backslashes as slashes, so inputs like
 * "/\evil.example" also need normalization. This only allocates when those
 * rules would make the input protocol-relative.
 */
// eslint-disable-next-line no-control-regex
const protocolRelativePrefix = /^[\x00-\x20]*(?:[\\/][\t\n\r]*){2,}/

export function normalizeProtocolRelative(url: string): string {
  const match = protocolRelativePrefix.exec(url)
  return match ? '/' + url.slice(match[0].length) : url
}

function normalizeHref(href: string): string {
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(href)) {
    // eslint-disable-next-line no-control-regex
    href = href.replace(/[\x00-\x1f\x7f]/g, (character) =>
      '\t\n\r'.includes(character) ? '' : encodeURIComponent(character),
    )
  }
  return normalizeProtocolRelative(href)
}

export function createHistory(opts: {
  getLocation: () => HistoryLocation
  getLength: () => number
  pushState: (path: string, state: any) => void
  replaceState: (path: string, state: any) => void
  go: (n: number, ignoreBlocker: boolean) => void
  back: (ignoreBlocker: boolean) => void
  forward: (ignoreBlocker: boolean) => void
  createHref: (path: string) => string
  flush?: () => void
  destroy?: () => void
  /** @deprecated Never called: a blocked navigation changes nothing. */
  onBlocked?: () => void
  /** @deprecated Never called: the history keeps its blockers itself. */
  getBlockers?: () => Array<NavigationBlocker>
  setBlockers?: (blockers: Array<NavigationBlocker>) => void
  // Avoid notifying on forward/back/go, used for browser history as we already get notified by the popstate event
  notifyOnIndexChange?: boolean
}): RouterHistory {
  let location = opts.getLocation()
  let blockers: Array<NavigationBlocker> = []
  const subscribers = new Set<(opts: SubscriberArgs) => void>()

  const notify = (action: SubscriberHistoryAction) => {
    location = opts.getLocation()
    subscribers.forEach((subscriber) => subscriber({ location, action }))
  }

  const handleIndexChange = (action: SubscriberHistoryAction) => {
    if (opts.notifyOnIndexChange ?? true) {
      notify(action)
    } else {
      location = opts.getLocation()
    }
  }

  const setBlockers = (next: Array<NavigationBlocker>) => {
    blockers = next
    opts.setBlockers?.(next)
  }

  const commit = async (
    type: 'PUSH' | 'REPLACE',
    path: string,
    state: any,
    navigateOpts: NavigateOptions | undefined,
  ) => {
    const isPush = type === 'PUSH'
    const index = location.state[stateIndexKey]
    state = assignKeyAndIndex(isPush ? index + 1 : index, state)
    if (!navigateOpts?.ignoreBlocker && typeof document !== 'undefined') {
      for (const blocker of blockers) {
        if (
          await blocker.blockerFn({
            currentLocation: location,
            nextLocation: parseHref(path, state),
            action: type,
          })
        ) {
          return
        }
      }
    }
    opts[isPush ? 'pushState' : 'replaceState'](path, state)
    notify({ type })
  }

  return {
    get location() {
      return location
    },
    get length() {
      return opts.getLength()
    },
    subscribers,
    subscribe: (cb) => {
      subscribers.add(cb)

      return () => {
        subscribers.delete(cb)
      }
    },
    push: (path, state, navigateOpts) => {
      commit('PUSH', path, state, navigateOpts)
    },
    replace: (path, state, navigateOpts) => {
      commit('REPLACE', path, state, navigateOpts)
    },
    go: (index, navigateOpts) => {
      opts.go(index, !!navigateOpts?.ignoreBlocker)
      handleIndexChange({ type: 'GO', index })
    },
    back: (navigateOpts) => {
      opts.back(!!navigateOpts?.ignoreBlocker)
      handleIndexChange({ type: 'BACK' })
    },
    forward: (navigateOpts) => {
      opts.forward(!!navigateOpts?.ignoreBlocker)
      handleIndexChange({ type: 'FORWARD' })
    },
    canGoBack: () => location.state[stateIndexKey] !== 0,
    createHref: (str) => opts.createHref(str),
    block: (blocker) => {
      setBlockers([...blockers, blocker])

      return () => {
        setBlockers(blockers.filter((b) => b !== blocker))
      }
    },
    flush: () => opts.flush?.(),
    destroy: () => opts.destroy?.(),
    notify,
    _getBlockers: () => blockers,
  }
}

function assignKeyAndIndex(index: number, state?: HistoryState) {
  const key = ((Math.random() * 1e9) | 0).toString(36)
  return {
    ...state,
    key, // TODO: Remove in v2 - use __TSR_key instead
    __TSR_key: key,
    __TSR_index: index,
  } as ParsedHistoryState
}

/**
 * Creates a history object that can be used to interact with the browser's
 * navigation. This is a lightweight API wrapping the browser's native methods.
 * It is designed to work with TanStack Router, but could be used as a standalone API as well.
 * IMPORTANT: This API implements history throttling via a microtask to prevent
 * excessive calls to the history API. In some browsers, calling history.pushState or
 * history.replaceState in quick succession can cause the browser to ignore subsequent
 * calls. This API smooths out those differences and ensures that your application
 * state will *eventually* match the browser state. In most cases, this is not a problem,
 * but if you need to ensure that the browser state is up to date, you can use the
 * `history.flush` method to immediately flush all pending state changes to the browser URL.
 * @param opts
 * @param opts.getHref A function that returns the current href (path + search + hash)
 * @param opts.createHref A function that takes a path and returns a href (path + search + hash)
 * @returns A history instance
 */
export function createBrowserHistory(opts?: {
  parseLocation?: () => HistoryLocation
  createHref?: (path: string) => string
  window?: any
}): RouterHistory {
  const win = opts?.window ?? window
  const nativeHistory = win.history

  const createHref = (path: string) =>
    normalizeHref(opts?.createHref ? opts.createHref(path) : path)
  const parseLocation =
    opts?.parseLocation ??
    (() =>
      parseHref(
        win.location.pathname + win.location.search + win.location.hash,
        nativeHistory.state,
      ))

  // The entry at which the router starts needs a key and an index.
  if (!(nativeHistory.state?.[stateIndexKey] >= 0)) {
    nativeHistory.replaceState(
      { ...assignKeyAndIndex(0), ...nativeHistory.state },
      '',
    )
  }

  // The entry that the router shows, and the one that the browser shows. They
  // differ from a press of the back or forward button until the blockers let the
  // router follow, or until the browser has returned.
  let currentLocation = parseLocation()
  let browserLocation = currentLocation
  // Other code can create an entry without an index.
  const getIndex = (location: HistoryLocation) =>
    location.state[stateIndexKey] || 0

  let nextPopIsGo = false
  let ignoreNextPop = false
  // TODO: An ignored traversal past a history boundary emits neither popstate
  // nor beforeunload, leaving these bypasses active for a later navigation.
  // The History API provides no completion signal for such no-op traversals.
  let skipBlockerNextPop = false
  let ignoreNextBeforeUnload = false

  let next:
    | undefined
    | [
        // The latest location that we were attempting to push/replace
        href: string,
        // The latest state that we were attempting to push/replace
        state: any,
        // Whether any queued update needs to push rather than replace
        isPush: boolean,
      ]

  // Whether the browser history changes because of `flush`.
  let isFlushing = false
  let isDestroyed = false

  // This function flushes the next update to the browser history
  const flush = () => {
    const update = next
    if (update && !isDestroyed) {
      // The browser or a patch of its history can throw or navigate.
      next = undefined
      isFlushing = true
      try {
        nativeHistory[update[2 /* is push */] ? 'pushState' : 'replaceState'](
          update[1 /* state */],
          '',
          update[0 /* href */],
        )
      } catch (error) {
        // The browser still shows the entry before.
        browserLocation = parseLocation()
        throw error
      } finally {
        isFlushing = false
      }
    }
  }

  // This function queues up a call to update the browser history
  const queueHistoryAction = (
    isPush: boolean,
    destHref: string,
    state: any,
  ) => {
    // A formatter changes the URL space and must receive the original input.
    // Otherwise parseHref below already produces the browser destination.
    const href = opts?.createHref && createHref(destHref)

    // The updates of one tick make one entry. A replace keeps the index of its
    // entry, also when it has none.
    state[stateIndexKey] =
      isPush && !next?.[2 /* is push */]
        ? getIndex(browserLocation) + 1
        : browserLocation.state[stateIndexKey]

    // Keep the optimistic location in the router's logical URL space.
    browserLocation = currentLocation = parseHref(destHref, state)

    if (!next) {
      // Schedule an update to the browser history
      queueMicrotask(flush)
    }

    // Keep track of the next location we need to flush to the URL
    next = [
      href ?? currentLocation.href,
      state,
      next?.[2 /* is push */] || isPush,
    ]
  }

  const traverse = (n: number, ignoreBlocker: boolean) => {
    if (ignoreBlocker) {
      skipBlockerNextPop = true
      ignoreNextBeforeUnload = true
    }
    nativeHistory.go(n)
  }

  const onPushPopEvent = async () => {
    // Same-document traversals do not fire beforeunload, so consume their
    // exemption here instead of carrying it into a later document navigation.
    ignoreNextBeforeUnload = false

    const nextLocation = (browserLocation = parseLocation())
    if (ignoreNextPop) {
      ignoreNextPop = false
      return
    }

    const delta = getIndex(nextLocation) - getIndex(currentLocation)
    const type =
      nextPopIsGo || Math.abs(delta) !== 1
        ? 'GO'
        : delta < 0
          ? 'BACK'
          : 'FORWARD'
    const blockers = skipBlockerNextPop ? [] : history._getBlockers()
    nextPopIsGo = skipBlockerNextPop = false

    for (const blocker of blockers) {
      const isBlocked = await blocker.blockerFn({
        currentLocation,
        nextLocation,
        action: type,
      })
      if (isDestroyed || browserLocation !== nextLocation) {
        // Another navigation has already taken the place of this one.
        return
      }
      if (isBlocked) {
        // `go(0)` would reload the page.
        if (delta) {
          ignoreNextPop = true
          nativeHistory.go(-delta)
        }
        return
      }
    }

    currentLocation = nextLocation
    history.notify(type === 'GO' ? { type, index: delta } : { type })
  }

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    // One blocker that wants it is enough.
    if (
      !ignoreNextBeforeUnload &&
      history
        ._getBlockers()
        .some(
          ({ enableBeforeUnload }) =>
            (typeof enableBeforeUnload === 'function'
              ? enableBeforeUnload()
              : (enableBeforeUnload ?? true)) === true,
        )
    ) {
      e.preventDefault()
      e.returnValue = ''
    }
    ignoreNextBeforeUnload = false
  }

  const history = createHistory({
    getLocation: () => currentLocation,
    getLength: () => nativeHistory.length,
    pushState: (href, state) => queueHistoryAction(true, href, state),
    replaceState: (href, state) => queueHistoryAction(false, href, state),
    back: (ignoreBlocker) => traverse(-1, ignoreBlocker),
    forward: (ignoreBlocker) => traverse(1, ignoreBlocker),
    go: (n, ignoreBlocker) => {
      nextPopIsGo = true
      traverse(n, ignoreBlocker)
    },
    createHref,
    flush,
    destroy: () => {
      // A load that is still running must not change the URL of another app.
      isDestroyed = true
      restorePushState()
      restoreReplaceState()
      win.removeEventListener(beforeUnloadEvent, onBeforeUnload, true)
      win.removeEventListener(popStateEvent, onPushPopEvent)
    },
    notifyOnIndexChange: false,
  })

  history._ignoreNextBeforeUnload = (href) => {
    ignoreNextBeforeUnload = false
    try {
      href = new URL(href, win.document.baseURI).href
      // External handlers and same-document fragments may emit neither
      // beforeunload nor popstate, leaving an exemption for a later departure.
      ignoreNextBeforeUnload =
        /^https?:/.test(href) &&
        !href.startsWith(win.location.href.split('#')[0] + '#')
    } catch {
      // Invalid URLs cannot unload the document.
    }
  }

  win.addEventListener(beforeUnloadEvent, onBeforeUnload, true)
  win.addEventListener(popStateEvent, onPushPopEvent)

  // Other code can change the browser history, too.
  const patch = (
    method: 'pushState' | 'replaceState',
    type: 'PUSH' | 'REPLACE',
  ) => {
    const original = nativeHistory[method]
    nativeHistory[method] = (...args: Array<unknown>) => {
      // The update that the router has queued before comes first.
      flush()
      original.apply(nativeHistory, args)
      if (!isFlushing && !history._ignoreSubscribers) {
        browserLocation = currentLocation = parseLocation()
        history.notify({ type })
      }
    }
    return () => {
      nativeHistory[method] = original
    }
  }
  const restorePushState = patch('pushState', 'PUSH')
  const restoreReplaceState = patch('replaceState', 'REPLACE')

  return history
}

/**
 * Create a hash-based history implementation.
 * Useful for static hosts or environments without server URL rewriting.
 * @link https://tanstack.com/router/latest/docs/framework/react/guide/history-types
 */
export function createHashHistory(opts?: { window?: any }): RouterHistory {
  const win = opts?.window ?? window
  return createBrowserHistory({
    window: win,
    parseLocation: () => {
      // `#/path?query#fragment`: the router's own fragment starts at the
      // second '#'. A non-empty `location.hash` always starts with '#'.
      const hash = win.location.hash
      let hashIndex = hash.indexOf('#', 1)
      if (hashIndex < 0) {
        hashIndex = hash.length
      }
      return parseHref(
        `${hash ? hash.slice(1, hashIndex) : '/'}${win.location.search}${hash.slice(hashIndex)}`,
        win.history.state,
      )
    },
    createHref: (href) =>
      `${win.location.pathname}${win.location.search}#${href}`,
  })
}

/**
 * Create an in-memory history implementation.
 * Ideal for server rendering, tests, and non-DOM environments.
 * @link https://tanstack.com/router/latest/docs/framework/react/guide/history-types
 */
export function createMemoryHistory(
  opts: {
    initialEntries: Array<string>
    initialIndex?: number
  } = {
    initialEntries: ['/'],
  },
): RouterHistory {
  const entries = opts.initialEntries
  const states = entries.map((_entry, index) => assignKeyAndIndex(index))
  let index = opts.initialIndex ?? entries.length
  const go = (n: number) => {
    index = Math.min(Math.max(index + n, 0), entries.length - 1)
  }
  // Start at one of the entries, by default at the last one.
  go(0)
  const replaceState = (path: string, state: any) => {
    // Another navigation can change the index while a blocker decides.
    state[stateIndexKey] = index
    states[index] = state
    entries[index] = path
  }

  return createHistory({
    getLocation: () => parseHref(entries[index]!, states[index]),
    getLength: () => entries.length,
    pushState: (path, state) => {
      // Removes all subsequent entries after the current index to start a new branch
      if (++index < entries.length) {
        entries.length = states.length = index
      }
      replaceState(path, state)
    },
    replaceState,
    go,
    back: () => go(-1),
    forward: () => go(1),
    createHref: normalizeHref,
  })
}

const noop = () => {}

class ServerHistory implements RouterHistory {
  declare private _subscribers?: RouterHistory['subscribers']

  constructor(public location: HistoryLocation) {}

  get length() {
    return 1
  }

  // Preserve the history interface without allocating a Set for each request.
  get subscribers() {
    return (this._subscribers ??= new Set())
  }

  subscribe() {
    return noop
  }

  push() {}
  replace() {}
  go() {}
  back() {}
  forward() {}

  canGoBack() {
    return false
  }

  createHref(href: string) {
    return normalizeHref(href)
  }

  block() {
    return noop
  }

  flush() {}
  destroy() {}
  notify() {}

  _getBlockers(): Array<NavigationBlocker> {
    return []
  }
}

/** A fixed request location; server navigation is a no-op. */
export function createServerHistory(href: string): RouterHistory {
  return new ServerHistory(parseHref(href, undefined))
}

export function parseHref(
  href: string,
  state: ParsedHistoryState | undefined,
): HistoryLocation {
  href = normalizeHref(href)
  // Each part starts where the one before it ends.
  let hashIndex = href.indexOf('#')
  if (hashIndex < 0) {
    hashIndex = href.length
  }
  let searchIndex = href.indexOf('?')
  if (searchIndex < 0 || searchIndex > hashIndex) {
    searchIndex = hashIndex
  }

  return {
    href,
    pathname: href.slice(0, searchIndex),
    search: href.slice(searchIndex, hashIndex),
    hash: href.slice(hashIndex),
    state: state || assignKeyAndIndex(0),
  }
}
