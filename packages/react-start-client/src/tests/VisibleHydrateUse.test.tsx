import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Hydrate } from '../Hydrate'
import { visible } from '../hydration'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Own file and no act(): React warns about a conditional use() only once per
// module load, and act() replays the suspended component instead.
it('keeps calling use() after a visible gate opens', async () => {
  const consoleError = vi.spyOn(console, 'error')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  let intersect!: () => void
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(notify: IntersectionObserverCallback) {
        intersect = () =>
          notify(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          )
      }
      observe() {}
      disconnect() {}
    },
  )
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  root.render(
    <Hydrate when={visible()}>
      <p>child</p>
    </Hydrate>,
  )
  await vi.waitFor(() => expect(intersect).toBeDefined())
  intersect()

  await vi.waitFor(() => expect(container.textContent).toBe('child'))
  expect(consoleError.mock.calls.join('\n')).not.toContain('use()')
  root.unmount()
  container.remove()
})
