import { vi } from 'vitest'
import type { Mock } from 'vitest'

/** Run only scripts from the test router's own renderRouterToString output. */
export function readServerDocument(html: string) {
  const serverDocument = new DOMParser().parseFromString(html, 'text/html')
  const currentScript = vi.spyOn(document, 'currentScript', 'get')
  try {
    for (const script of serverDocument.querySelectorAll('script')) {
      currentScript.mockReturnValue(script)
      new Function(script.textContent ?? '')()
      script.remove()
    }
  } finally {
    currentScript.mockRestore()
  }
  return serverDocument
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
