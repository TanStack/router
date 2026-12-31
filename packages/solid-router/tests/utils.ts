import { vi } from 'vitest'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import type { AnyRouter } from '../src'
import type { Mock } from 'vitest'

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

export function createTimer() {
  let time = Date.now()

  return {
    start: () => {
      time = Date.now()
    },
    getTime: () => {
      return Date.now() - time
    },
  }
}

/** Runs the scripts of the document that a server renders. */
export async function openDocument(router: AnyRouter) {
  attachRouterServerSsrUtils({ router, manifest: undefined })
  await router.load()
  await router.serverSsr!.dehydrate()
  const currentScript = vi.spyOn(document, 'currentScript', 'get')
  for (const { children } of router.serverSsr!.takeInitialHydrationScriptTags()!
    .before) {
    currentScript.mockReturnValue(document.createElement('script'))
    new Function(children!)()
  }
  router.serverSsr!.cleanup()
  // What `generateHydrationScript()` adds.
  Object.assign(window, {
    _$HY: { events: [], completed: new WeakSet(), r: {}, fe() {} },
  })
}

export function closeDocument() {
  vi.restoreAllMocks()
  delete window.$_TSR
  delete (window as { $R?: unknown }).$R
  delete (window as { _$HY?: unknown })._$HY
  document.body.innerHTML = ''
}

export const getIntersectionObserverMock = ({
  observe,
  disconnect,
  onCreate,
}: {
  observe: Mock
  disconnect: Mock
  onCreate?: (callback: IntersectionObserverCallback) => void
}) => {
  return class IO implements IntersectionObserver {
    root: Document | Element | null
    rootMargin: string
    scrollMargin: string
    thresholds: Array<number>
    constructor(
      _cb: IntersectionObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      onCreate?.(_cb)
      this.root = options?.root ?? null
      this.rootMargin = options?.rootMargin ?? '0px'
      this.scrollMargin = options?.scrollMargin ?? '0px'
      this.thresholds = options?.threshold ?? ([0] as any)
    }

    takeRecords(): Array<IntersectionObserverEntry> {
      return []
    }
    unobserve(): void {}
    observe(): void {
      observe()
    }
    disconnect(): void {
      disconnect()
    }
  }
}

export function getSearchParamsFromURI(uri: string) {
  const [, paramString] = uri.split('?')
  return new URLSearchParams(paramString)
}
