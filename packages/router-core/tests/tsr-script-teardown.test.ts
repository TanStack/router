import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import minifiedTsrBootStrapScript from '../src/ssr/tsrScript?script-string'
import type { TsrSsrGlobal } from '../src/ssr/types'

// Assign `self.$_TSR`.
function installBootstrap(): TsrSsrGlobal {
  new Function(minifiedTsrBootStrapScript)()
  return window.$_TSR!
}

describe('$_TSR client teardown', () => {
  beforeEach(() => {
    window.$R = { tsr: [] }
    delete window.$_TSR
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.$_TSR
    delete window.$R
  })

  test('keeps accepting streamed values until the document is parsed', () => {
    const readyState = vi
      .spyOn(document, 'readyState', 'get')
      .mockReturnValue('loading')
    const tsr = installBootstrap()
    tsr.initialized = true

    tsr.h()
    const lateScript = vi.fn()
    window.$_TSR!.p(lateScript)
    expect(lateScript).toHaveBeenCalledOnce()
    expect(window.$R.tsr).toBeDefined()

    readyState.mockReturnValue('interactive')
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))
    expect(window.$_TSR).toBeUndefined()
    expect(window.$R.tsr).toBeUndefined()
  })

  test('frees the initial page data once the document is parsed', async () => {
    setFlagsFromString('--expose-gc')
    const gc: () => void = runInNewContext('gc')
    const readyState = vi
      .spyOn(document, 'readyState', 'get')
      .mockReturnValue('loading')
    function hydrate() {
      const tsr = installBootstrap()
      tsr.router = { manifest: undefined, matches: [] }
      const pageData = new WeakRef(tsr.router)
      tsr.h()
      return pageData
    }
    const pageData = hydrate()

    readyState.mockReturnValue('interactive')
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))

    // A WeakRef keeps its target alive until the current job ends.
    await new Promise((resolve) => setTimeout(resolve, 0))
    gc()
    expect(pageData.deref()).toBeUndefined()
  })

  test.each(['interactive', 'complete'] as const)(
    'tears down right after hydration when the document is %s',
    (readyState) => {
      vi.spyOn(document, 'readyState', 'get').mockReturnValue(readyState)
      const tsr = installBootstrap()
      expect(window.$_TSR).toBeDefined()

      tsr.h()

      expect(window.$_TSR).toBeUndefined()
      expect(window.$R.tsr).toBeUndefined()
    },
  )
})
