import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hydrateIdAttribute } from '@tanstack/start-client-core/hydration/constants'
import { Hydrate } from '../Hydrate'
import {
  condition,
  idle,
  interaction,
  load,
  never,
  visible,
} from '../hydration'
import type { HydrateProps, HydrationPrefetchStrategy } from '../Hydrate'

const InternalHydrate = Hydrate as React.ComponentType<
  HydrateProps & { p?: () => Promise<void>; h?: string }
>

const hydrateIdSelector = `[${hydrateIdAttribute}]`

function getMarker() {
  const marker = document.querySelector(hydrateIdSelector)

  if (!marker) {
    throw new Error('Expected Hydrate marker to exist')
  }

  return marker
}

function InteractiveChild() {
  const [count, setCount] = React.useState(0)
  const [hydrated, setHydrated] = React.useState(false)

  React.useEffect(() => {
    setHydrated(true)
  }, [])

  return (
    <button
      data-testid="child"
      data-hydrated={hydrated ? 'true' : 'false'}
      onClick={() => setCount((prev) => prev + 1)}
    >
      {count}
    </button>
  )
}

function NamedInteractiveChild(props: { id: string }) {
  const [hydrated, setHydrated] = React.useState(false)

  React.useEffect(() => {
    setHydrated(true)
  }, [])

  return (
    <button
      data-testid={`child-${props.id}`}
      data-hydrated={hydrated ? 'true' : 'false'}
    >
      {props.id}
    </button>
  )
}

function createSuspendingChild() {
  let resolve!: () => void
  let resolved = false
  const promise = new Promise<void>((resolvePromise) => {
    resolve = () => {
      resolved = true
      resolvePromise()
    }
  })

  function SuspendingChild() {
    if (!resolved) {
      throw promise
    }

    return <div data-testid="child">child</div>
  }

  return { resolve, SuspendingChild }
}

async function expectNoHydrationAfterDefaultIntentEvents() {
  const marker = getMarker()

  expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
    'false',
  )

  await act(async () => {
    fireEvent.pointerEnter(marker)
    fireEvent.focusIn(marker)
    fireEvent.pointerDown(marker)
    fireEvent.click(marker)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

  expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
    'false',
  )
}

async function fireIntent(event: () => void) {
  await act(async () => {
    event()
    await Promise.resolve()
  })
}

async function renderAsync(ui: React.ReactElement) {
  await act(async () => {
    render(ui)
    await Promise.resolve()
  })
}

async function hydrateFromServer(
  ui: React.ReactElement,
  beforeHydrate?: () => void,
) {
  vi.stubGlobal('window', undefined)
  const html = renderToString(ui)
  vi.unstubAllGlobals()
  beforeHydrate?.()

  const container = document.createElement('div')
  document.body.append(container)
  container.innerHTML = html

  let root!: ReturnType<typeof hydrateRoot>
  await act(async () => {
    root = hydrateRoot(container, ui)
    await Promise.resolve()
  })

  return { container, html, root }
}

async function unmountHydratedRoot(
  root: ReturnType<typeof hydrateRoot>,
  container: Element,
) {
  await act(async () => {
    root.unmount()
  })
  container.remove()
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Hydrate', () => {
  it.each([false, true])(
    'preserves the inline idle deadline across parent renders (idle callback: %s)',
    async (idleCallback) => {
      let update!: () => void
      const onHydrated = vi.fn()
      const requestIdleCallback = vi.fn(
        (callback: IdleRequestCallback, options?: IdleRequestOptions) =>
          Number(
            setTimeout(
              () => callback({ didTimeout: true, timeRemaining: () => 0 }),
              options?.timeout,
            ),
          ),
      )
      const cancelIdleCallback = vi.fn((handle: number) => clearTimeout(handle))

      function Parent() {
        const [count, setCount] = React.useState(0)
        update = () => setCount((value) => value + 1)
        return (
          <>
            <span>{count}</span>
            <Hydrate when={idle({ timeout: 240 })} onHydrated={onHydrated}>
              <InteractiveChild />
            </Hydrate>
          </>
        )
      }

      const { container, root } = await hydrateFromServer(<Parent />, () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        vi.stubGlobal(
          'requestIdleCallback',
          idleCallback ? requestIdleCallback : undefined,
        )
        vi.stubGlobal('cancelIdleCallback', cancelIdleCallback)
      })

      try {
        for (let count = 0; count < 4; count++) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(40)
            update()
          })
        }
        await act(async () => {
          await vi.advanceTimersByTimeAsync(79)
        })
        expect(onHydrated).not.toHaveBeenCalled()
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1)
        })
        expect(onHydrated).toHaveBeenCalledTimes(1)
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it.each([
    { initial: undefined, next: 2000, deadline: 2000 },
    { initial: 240, next: 80, deadline: 180 },
    { initial: 240, next: 0, deadline: 100 },
  ])(
    'uses the idle deadline $deadline when timeout changes from $initial to $next',
    async ({ initial, next, deadline }) => {
      let update!: (timeout: number) => void
      const onHydrated = vi.fn()

      function Parent() {
        const [timeout, setTimeout] = React.useState(initial)
        update = setTimeout
        return (
          <Hydrate when={idle({ timeout })} onHydrated={onHydrated}>
            <InteractiveChild />
          </Hydrate>
        )
      }

      const { container, root } = await hydrateFromServer(<Parent />, () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        vi.stubGlobal('requestIdleCallback', undefined)
      })
      try {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(100)
          update(next)
        })
        const remaining = deadline - 100
        if (remaining > 0) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(remaining - 1)
          })
          expect(onHydrated).not.toHaveBeenCalled()
        }
        await act(async () => {
          await vi.advanceTimersByTimeAsync(Math.min(remaining, 1))
        })
        expect(onHydrated).toHaveBeenCalledTimes(1)
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it('replaces custom setup functions that override an idle strategy', async () => {
    const firstCleanup = vi.fn()
    const secondCleanup = vi.fn()
    const firstSetup = vi.fn(() => firstCleanup)
    const secondSetup = vi.fn(() => secondCleanup)
    const onHydrated = vi.fn()
    let update!: (phase: number) => void

    function Parent() {
      const [phase, setPhase] = React.useState(0)
      update = setPhase
      const strategy = idle({ timeout: 240 })
      if (phase > 0) {
        strategy._s = phase === 1 ? firstSetup : secondSetup
      }
      return (
        <Hydrate when={strategy} onHydrated={onHydrated}>
          <InteractiveChild />
        </Hydrate>
      )
    }

    const { container, root } = await hydrateFromServer(<Parent />, () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      vi.stubGlobal('requestIdleCallback', undefined)
    })
    try {
      await act(async () => {
        update(1)
      })
      expect(firstSetup).toHaveBeenCalledTimes(1)
      await act(async () => {
        update(2)
      })
      expect(firstCleanup).toHaveBeenCalledTimes(1)
      expect(secondSetup).toHaveBeenCalledTimes(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(onHydrated).not.toHaveBeenCalled()
    } finally {
      await unmountHydratedRoot(root, container)
    }
    expect(secondCleanup).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])(
    'cancels pending idle hydration on unmount (idle callback: %s)',
    async (idleCallback) => {
      const onHydrated = vi.fn()
      const cancelIdleCallback = (handle: number) => clearTimeout(handle)
      const { container, root } = await hydrateFromServer(
        <Hydrate when={idle({ timeout: 240 })} onHydrated={onHydrated}>
          <InteractiveChild />
        </Hydrate>,
        () => {
          vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
          vi.stubGlobal(
            'requestIdleCallback',
            idleCallback
              ? (callback: IdleRequestCallback, options?: IdleRequestOptions) =>
                  Number(
                    setTimeout(
                      () =>
                        callback({ didTimeout: true, timeRemaining: () => 0 }),
                      options?.timeout,
                    ),
                  )
              : undefined,
          )
          vi.stubGlobal('cancelIdleCallback', cancelIdleCallback)
        },
      )
      await unmountHydratedRoot(root, container)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(onHydrated).not.toHaveBeenCalled()
    },
  )

  it('uses a single custom interaction event instead of the default intent events', async () => {
    const { container, html, root } = await hydrateFromServer(
      <Hydrate
        when={interaction({ events: 'dblclick' })}
        fallback={<div data-testid="fallback">fallback</div>}
      >
        <InteractiveChild />
      </Hydrate>,
    )

    try {
      expect(html).toContain('data-testid="child"')
      expect(html).not.toContain('data-testid="fallback"')
      expect(screen.queryByTestId('fallback')).toBeNull()
      await expectNoHydrationAfterDefaultIntentEvents()

      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('uses every event in a custom interaction event list', async () => {
    const { container, root } = await hydrateFromServer(
      <Hydrate
        when={interaction({ events: ['contextmenu', 'dblclick'] })}
        fallback={<div data-testid="fallback">fallback</div>}
      >
        <InteractiveChild />
      </Hydrate>,
    )

    try {
      expect(screen.queryByTestId('fallback')).toBeNull()
      await expectNoHydrationAfterDefaultIntentEvents()

      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('omits never content when mounted after the app is already hydrated', async () => {
    await renderAsync(
      <Hydrate when={never()}>
        <InteractiveChild />
      </Hydrate>,
    )

    expect(screen.queryByTestId('child')).toBeNull()
  })

  it('shows fallback for a client-only mount while children suspend', async () => {
    const { resolve, SuspendingChild } = createSuspendingChild()

    await renderAsync(
      <Hydrate
        when={load()}
        fallback={<div data-testid="fallback">fallback</div>}
      >
        <SuspendingChild />
      </Hydrate>,
    )

    expect(screen.getByTestId('fallback').textContent).toBe('fallback')
    expect(screen.queryByTestId('child')).toBeNull()

    await act(async () => {
      resolve()
      await Promise.resolve()
    })

    await screen.findByTestId('child')
    expect(screen.queryByTestId('fallback')).toBeNull()
  })

  it('does not use fallback for an initial never boundary', async () => {
    const { container, html, root } = await hydrateFromServer(
      <Hydrate
        when={never()}
        fallback={<div data-testid="fallback">fallback</div>}
      >
        <InteractiveChild />
      </Hydrate>,
    )

    try {
      expect(html).toContain('data-testid="child"')
      expect(html).not.toContain('data-testid="fallback"')
      expect(screen.queryByTestId('fallback')).toBeNull()

      fireEvent.click(screen.getByTestId('child'))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )
      expect(screen.getByTestId('child').textContent).toBe('0')
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('keeps repeated split boundaries independently gated', async () => {
    const { container, root } = await hydrateFromServer(
      <>
        <InternalHydrate when={interaction()} h="shared-boundary">
          <NamedInteractiveChild id="one" />
        </InternalHydrate>
        <InternalHydrate when={interaction()} h="shared-boundary">
          <NamedInteractiveChild id="two" />
        </InternalHydrate>
      </>,
    )

    try {
      const markers = container.querySelectorAll(hydrateIdSelector)

      expect(markers).toHaveLength(2)
      expect(markers[0]!.getAttribute(hydrateIdAttribute)).not.toBe(
        markers[1]!.getAttribute(hydrateIdAttribute),
      )
      expect(
        screen.getByTestId('child-one').getAttribute('data-hydrated'),
      ).toBe('false')
      expect(
        screen.getByTestId('child-two').getAttribute('data-hydrated'),
      ).toBe('false')

      await fireIntent(() =>
        markers[0]!.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(
          screen.getByTestId('child-one').getAttribute('data-hydrated'),
        ).toBe('true'),
      )
      expect(
        screen.getByTestId('child-two').getAttribute('data-hydrated'),
      ).toBe('false')
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('fires onHydrated once after the client hydration commit', async () => {
    const onHydrated = vi.fn()
    const app = (
      <Hydrate when={load()} onHydrated={onHydrated}>
        <div data-testid="child">child</div>
      </Hydrate>
    )

    vi.stubGlobal('window', undefined)
    const html = renderToString(app)
    expect(html).toContain('child')
    expect(onHydrated).not.toHaveBeenCalled()
    vi.unstubAllGlobals()

    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = html

    let root!: ReturnType<typeof hydrateRoot>
    await act(async () => {
      root = hydrateRoot(container, app)
    })

    await waitFor(() => expect(onHydrated).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByTestId('child'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(onHydrated).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('prefetches split children without hydrating the boundary', async () => {
    const preload = vi.fn(() => Promise.resolve())

    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={idle({ timeout: 1 })}
        p={preload}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    try {
      await waitFor(() => expect(preload).toHaveBeenCalledTimes(1))
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )

      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
      expect(preload).toHaveBeenCalledTimes(1)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('does not evaluate dynamic when callbacks on the server', async () => {
    const when = vi.fn(() => interaction({ events: 'dblclick' }))

    vi.stubGlobal('window', undefined)
    const html = renderToString(
      <Hydrate when={when}>
        <InteractiveChild />
      </Hydrate>,
    )
    vi.unstubAllGlobals()

    expect(when).not.toHaveBeenCalled()
    expect(html).toContain('data-ts-hydrate-when="dynamic"')

    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = html

    let root!: ReturnType<typeof hydrateRoot>
    try {
      await act(async () => {
        root = hydrateRoot(
          container,
          <Hydrate when={when}>
            <InteractiveChild />
          </Hydrate>,
        )
        await Promise.resolve()
      })

      expect(when).toHaveBeenCalled()
      await expectNoHydrationAfterDefaultIntentEvents()

      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('replays an interaction captured before the Hydrate component hydrates', async () => {
    const when = () => interaction({ events: 'click' })

    vi.stubGlobal('window', undefined)
    const html = renderToString(
      <Hydrate when={when}>
        <InteractiveChild />
      </Hydrate>,
    )
    vi.unstubAllGlobals()

    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = html

    const button = container.querySelector('[data-testid="child"]')
    if (!button) {
      throw new Error('Expected server-rendered child button')
    }

    button.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    )

    let root!: ReturnType<typeof hydrateRoot>
    try {
      await act(async () => {
        root = hydrateRoot(
          container,
          <Hydrate when={when}>
            <InteractiveChild />
          </Hydrate>,
        )
        await Promise.resolve()
      })

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
      await waitFor(() =>
        expect(screen.getByTestId('child').textContent).toBe('1'),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('blocks hydration on awaited procedural prefetch work', async () => {
    const preload = vi.fn(() => Promise.resolve())
    let resolvePrefetch!: () => void
    const prefetchBlocker = new Promise<void>((resolve) => {
      resolvePrefetch = resolve
    })
    const waitReasons: Array<string> = []
    const neverPrefetches = {
      _t: 'idle',
      _s: () => () => {},
    } as HydrationPrefetchStrategy<'idle'>

    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={async ({ waitFor, preload }) => {
          waitReasons.push(await waitFor(neverPrefetches))
          await preload()
          await prefetchBlocker
        }}
        p={preload}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    try {
      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() => expect(waitReasons).toEqual(['hydrate']))
      expect(preload).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )

      await act(async () => {
        resolvePrefetch()
        await prefetchBlocker
        await Promise.resolve()
      })

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('hydrates on interaction after StrictMode reconnects its effects', async () => {
    const { container, root } = await hydrateFromServer(
      <React.StrictMode>
        <Hydrate when={interaction()}>
          <InteractiveChild />
        </Hydrate>
      </React.StrictMode>,
    )

    try {
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )

      await fireIntent(() => fireEvent.pointerEnter(getMarker()))

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('restarts procedural prefetch after StrictMode reconnects its effects', async () => {
    const waitReasons: Array<string> = []
    const neverPrefetches = {
      _t: 'idle',
      _s: () => () => {},
    } as HydrationPrefetchStrategy<'idle'>

    const { container, root } = await hydrateFromServer(
      <React.StrictMode>
        <Hydrate
          when={interaction()}
          prefetch={async ({ waitFor }) => {
            waitReasons.push(await waitFor(neverPrefetches))
          }}
        >
          <InteractiveChild />
        </Hydrate>
      </React.StrictMode>,
    )

    try {
      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() => expect(waitReasons.at(-1)).toBe('hydrate'))
      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('hydrates when a condition strategy changes after the initial render', async () => {
    function ConditionHarness() {
      const [ready, setReady] = React.useState(false)

      return (
        <>
          <button data-testid="ready" onClick={() => setReady(true)}>
            ready
          </button>
          <Hydrate when={condition(ready)}>
            <InteractiveChild />
          </Hydrate>
        </>
      )
    }

    const { container, root } = await hydrateFromServer(<ConditionHarness />)

    try {
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )

      await act(async () => {
        fireEvent.click(screen.getByTestId('ready'))
        await Promise.resolve()
      })

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('does not block hydration on fire-and-forget procedural prefetch work', async () => {
    let resolvePrefetch!: () => void
    const prefetchBlocker = new Promise<void>((resolve) => {
      resolvePrefetch = resolve
    })

    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={() => {
          void prefetchBlocker
        }}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    try {
      await fireIntent(() =>
        getMarker().dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true }),
        ),
      )

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )

      await act(async () => {
        resolvePrefetch()
        await prefetchBlocker
      })
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('aborts procedural prefetch when the boundary unmounts', async () => {
    const signals: Array<AbortSignal> = []

    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={({ signal }) => {
          signals.push(signal)
          return new Promise<void>(() => {})
        }}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(false)

    await unmountHydratedRoot(root, container)
    expect(signals[0]!.aborted).toBe(true)
  })

  it('delegates nested interaction boundaries at runtime', async () => {
    const { container, root } = await hydrateFromServer(
      <Hydrate when={idle({ timeout: 1000 })}>
        <Hydrate when={interaction()}>
          <InteractiveChild />
        </Hydrate>
      </Hydrate>,
    )

    try {
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )

      await fireIntent(() => {
        fireEvent.click(screen.getByTestId('child'))
      })

      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  // `visible()` reads its gate's mutable flag during render (`if (!g.r) use(g.p)`).
  // React replays a component that suspended in `use` with its re-render
  // dispatcher, and only `use` switches away from it: when the intersection
  // arrives while React waits to replay, the flag is true, the replay skips
  // `use`, and a hook after it would throw "Update hook called on initial render"
  // (#467 in production). React would then discard the boundary's server HTML.
  // Which task the intersection lands in is the browser's choice, so this runs
  // it in each of the tasks around the boundary's first hydration attempt.
  it('hydrates a visible boundary whichever task the intersection arrives in', async () => {
    const actEnvironment = globalThis as {
      IS_REACT_ACT_ENVIRONMENT?: boolean
    }
    const wasActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = false
    const nextTask = () => new Promise((resolve) => setImmediate(resolve))
    const app = (onHydrated?: () => void) => (
      <Hydrate
        when={visible()}
        fallback={<p>fallback</p>}
        onHydrated={onHydrated}
      >
        <p>child</p>
      </Hydrate>
    )
    vi.stubGlobal('window', undefined)
    const html = renderToString(app())
    vi.unstubAllGlobals()
    const failed: Array<{ tasks: number; errors: Array<string> }> = []
    try {
      for (let tasks = 0; tasks < 12; tasks++) {
        vi.stubGlobal(
          'IntersectionObserver',
          class {
            constructor(private notify: IntersectionObserverCallback) {}
            observe() {
              void (async () => {
                for (let task = 0; task < tasks; task++) {
                  await nextTask()
                }
                this.notify(
                  [{ isIntersecting: true } as IntersectionObserverEntry],
                  this as unknown as IntersectionObserver,
                )
              })()
            }
            disconnect() {}
          },
        )
        const container = document.createElement('div')
        document.body.append(container)
        container.innerHTML = html
        const errors: Array<string> = []
        const hydrated = new Promise<void>((resolve) => {
          const root = hydrateRoot(
            container,
            app(() => {
              resolve()
              setImmediate(() => {
                root.unmount()
                container.remove()
              })
            }),
            {
              onRecoverableError: (error) => {
                errors.push(String((error as Error).cause ?? error))
              },
            },
          )
        })
        await hydrated
        if (errors.length > 0) {
          failed.push({ tasks, errors })
        }
      }
    } finally {
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = wasActEnvironment
    }
    expect(failed).toEqual([])
  })
})
