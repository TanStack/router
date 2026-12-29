export default function (storageKey: string, key?: string) {
  let byKey: Record<string, unknown> | undefined

  try {
    byKey = JSON.parse(sessionStorage.getItem(storageKey) || '{}')
  } catch {
    return
  }

  const activeHost = document as Document & {
    __tsrScrollRestoreCleanup?: () => void
  }
  activeHost.__tsrScrollRestoreCleanup?.()

  const restoreKey = key || history.state?.__TSR_key
  const hasOwn = Object.prototype.hasOwnProperty
  const rawEntries =
    byKey &&
    typeof byKey === 'object' &&
    restoreKey &&
    hasOwn.call(byKey, restoreKey)
      ? byKey[restoreKey]
      : undefined
  const elementEntries =
    rawEntries && typeof rawEntries === 'object'
      ? (rawEntries as Record<
          string,
          { scrollX?: number; scrollY?: number } | null | undefined
        >)
      : undefined

  let windowTarget: readonly [number, number] | undefined
  const elementTargets: Array<readonly [string, number, number]> = []

  if (elementEntries) {
    for (const elementSelector in elementEntries) {
      if (!hasOwn.call(elementEntries, elementSelector)) continue
      const entry = elementEntries[elementSelector]
      const x = entry?.scrollX
      const y = entry?.scrollY

      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (elementSelector === 'window') {
          windowTarget = [x!, y!]
        } else if (elementSelector) {
          elementTargets.push([elementSelector, x!, y!])
        }
      }
    }
  }

  const hash = windowTarget ? '' : location.hash.slice(1)
  const hashOptions = hash
    ? (history.state?.__hashScrollIntoViewOptions ?? true)
    : false

  const axisReached = (actual: number, target: number) =>
    target === 0 || Math.abs(actual - target) <= 1

  const applyElements = (pending: Array<readonly [string, number, number]>) => {
    for (let i = pending.length - 1; i >= 0; i--) {
      const [selector, x, y] = pending[i]!
      try {
        const element = document.querySelector(selector)
        if (element) {
          element.scrollLeft = x
          element.scrollTop = y
          if (
            axisReached(element.scrollLeft, x) &&
            axisReached(element.scrollTop, y)
          ) {
            pending.splice(i, 1)
          }
        }
      } catch {
        pending.splice(i, 1)
      }
    }
  }

  const applyHash = () => {
    if (!hash || !hashOptions) return true
    const el = document.getElementById(hash)
    if (el) {
      el.scrollIntoView(hashOptions)
      return true
    }
    return false
  }

  const windowReached = (x: number, y: number) =>
    axisReached(scrollX, x) && axisReached(scrollY, y)

  const root = document.documentElement
  let stylesHeld = false
  let hadStyleAttr = false
  let prevVisibility = ''
  let prevVisibilityPriority = ''
  let prevScrollBehavior = ''
  let prevScrollBehaviorPriority = ''
  let revealTimer: ReturnType<typeof setTimeout> | undefined

  const restoreRootStyle = () => {
    if (revealTimer !== undefined) {
      clearTimeout(revealTimer)
      revealTimer = undefined
    }
    if (!stylesHeld || !root) return
    stylesHeld = false
    if (prevVisibility) {
      root.style.setProperty(
        'visibility',
        prevVisibility,
        prevVisibilityPriority,
      )
    } else {
      root.style.removeProperty('visibility')
    }
    if (prevScrollBehavior) {
      root.style.setProperty(
        'scroll-behavior',
        prevScrollBehavior,
        prevScrollBehaviorPriority,
      )
    } else {
      root.style.removeProperty('scroll-behavior')
    }
    if (!hadStyleAttr && !root.style.length) {
      root.removeAttribute('style')
    }
  }

  const holdScrollBehavior = () => {
    if (stylesHeld || !root) return
    hadStyleAttr = root.hasAttribute('style')
    prevVisibility = root.style.getPropertyValue('visibility')
    prevVisibilityPriority = root.style.getPropertyPriority('visibility')
    prevScrollBehavior = root.style.getPropertyValue('scroll-behavior')
    prevScrollBehaviorPriority =
      root.style.getPropertyPriority('scroll-behavior')
    root.style.setProperty('scroll-behavior', 'auto', 'important')
    stylesHeld = true
  }

  applyElements(elementTargets)

  let windowDone = true
  let hashDone = true
  const needsNonZeroWindowScroll =
    windowTarget !== undefined &&
    (windowTarget[0] !== 0 || windowTarget[1] !== 0)

  if (windowTarget) {
    if (needsNonZeroWindowScroll) {
      holdScrollBehavior()
    }
    scrollTo(windowTarget[0], windowTarget[1])
    windowDone = windowReached(windowTarget[0], windowTarget[1])
    if (windowDone || document.readyState !== 'loading') {
      restoreRootStyle()
    }
  } else if (hash) {
    hashDone = applyHash()
  } else {
    scrollTo(0, 0)
  }

  if (
    document.readyState !== 'loading' ||
    (windowDone && hashDone && !elementTargets.length)
  ) {
    restoreRootStyle()
    return
  }

  // Hold paint only while a non-zero saved window offset is still unreachable
  // during streaming HTML parsing, preventing top-of-page flashes without
  // delaying first paint for top-of-page loads.
  if (!windowDone && needsNonZeroWindowScroll && root) {
    holdScrollBehavior()
    root.style.setProperty('visibility', 'hidden', 'important')
    revealTimer = setTimeout(restoreRootStyle, 1500)
  }

  let finished = false
  let mutationObserver: MutationObserver | undefined
  let resizeObserver: ResizeObserver | undefined
  const abortEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

  const cleanup = () => {
    if (finished) return
    finished = true
    if (activeHost.__tsrScrollRestoreCleanup === cleanup) {
      delete activeHost.__tsrScrollRestoreCleanup
    }
    restoreRootStyle()
    mutationObserver?.disconnect()
    resizeObserver?.disconnect()
    document.removeEventListener('readystatechange', onReadyStateChange)
    removeEventListener('DOMContentLoaded', onDocumentEnd)
    for (const eventName of abortEvents) {
      removeEventListener(eventName, onUserAbort, true)
    }
  }

  activeHost.__tsrScrollRestoreCleanup = cleanup

  const attempt = (isFinal: boolean) => {
    if (finished) return
    if (elementTargets.length) {
      applyElements(elementTargets)
    }
    if (!windowDone && windowTarget) {
      scrollTo(windowTarget[0], windowTarget[1])
      if (windowReached(windowTarget[0], windowTarget[1])) {
        windowDone = true
        restoreRootStyle()
      }
    }
    if (!hashDone) {
      hashDone = applyHash()
    }
    if (isFinal || (windowDone && hashDone && !elementTargets.length)) {
      cleanup()
    }
  }

  const onReadyStateChange = () => {
    if (document.readyState !== 'loading') {
      attempt(true)
    }
  }

  const onDocumentEnd = () => {
    attempt(true)
  }

  const onUserAbort = () => {
    cleanup()
  }

  if (typeof MutationObserver === 'function' && root) {
    mutationObserver = new MutationObserver(() => attempt(false))
    mutationObserver.observe(root, { childList: true, subtree: true })
  }

  if (!windowDone && typeof ResizeObserver === 'function' && root) {
    resizeObserver = new ResizeObserver(() => attempt(false))
    resizeObserver.observe(root)
  }

  document.addEventListener('readystatechange', onReadyStateChange)
  addEventListener('DOMContentLoaded', onDocumentEnd, { once: true })
  for (const eventName of abortEvents) {
    addEventListener(eventName, onUserAbort, {
      capture: true,
      passive: true,
      once: true,
    })
  }
}
