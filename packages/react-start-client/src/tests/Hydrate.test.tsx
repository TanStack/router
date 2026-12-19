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
import { createControlledPromise } from '@tanstack/react-router'
import {
  any,
  createTrigger,
  mount,
  visible as sharedVisible,
} from '@tanstack/router-core/triggers'
import { hydrateIdAttribute } from '@tanstack/start-client-core/hydration/constants'
import { Hydrate } from '../Hydrate'
import {
  condition,
  idle,
  interaction,
  load,
  never,
  onTrigger,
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

function mockVisibility() {
  let show!: () => void
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        notify: (entries: Array<{ isIntersecting: boolean }>) => void,
      ) {
        show = () => notify([{ isIntersecting: true }])
      }
      observe() {}
      disconnect() {}
    },
  )
  return () => show()
}

async function hydrateFromServer(
  ui: React.ReactElement,
  beforeHydrate?: () => void,
) {
  vi.stubGlobal('window', undefined)
  const html = renderToString(ui)
  vi.unstubAllGlobals()

  const container = document.createElement('div')
  document.body.append(container)
  container.innerHTML = html
  beforeHydrate?.()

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
  vi.unstubAllGlobals()
})

describe('Hydrate', () => {
  it.each([visible(), condition(false)])(
    'reports prefetch setup failure and releases earlier subscriptions for $_t',
    async (when) => {
      const stop = vi.fn()
      const pending = createTrigger(() => stop)
      const error = new Error('subscription failed')
      const failing = createTrigger(() => {
        throw error
      })
      const preload = vi.fn()
      const ui = (
        <InternalHydrate
          when={when}
          prefetch={any(pending(), failing())}
          p={preload}
        >
          <InteractiveChild />
        </InternalHydrate>
      )
      if (when._t === 'visible') {
        await expect(renderAsync(ui)).rejects.toBe(error)
      } else {
        const { container, root } = await hydrateFromServer(
          <InternalHydrate when={when} p={preload}>
            <InteractiveChild />
          </InternalHydrate>,
        )
        try {
          await expect(act(async () => root.render(ui))).rejects.toBe(error)
        } finally {
          await unmountHydratedRoot(root, container)
        }
      }
      expect(stop).toHaveBeenCalledOnce()
      expect(preload).not.toHaveBeenCalled()
    },
  )

  it('keeps an inline idle prefetch and mixed hydration wait across rerenders', async () => {
    const preload = vi.fn(() => Promise.resolve())
    const setup = vi.fn(() => {})
    const pending = createTrigger(setup)
    function Boundary() {
      return (
        <InternalHydrate
          when={onTrigger(any(pending(), interaction()))}
          prefetch={idle({ timeout: 100 })}
          p={preload}
        >
          <InteractiveChild />
        </InternalHydrate>
      )
    }

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { container, root } = await hydrateFromServer(<Boundary />)
    try {
      vi.advanceTimersByTime(60)
      await act(async () => root.render(<Boundary />))
      await act(async () => {
        vi.advanceTimersByTime(40)
      })
      expect(preload).toHaveBeenCalledTimes(1)
      expect(setup).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
      await unmountHydratedRoot(root, container)
    }
  })

  it('keeps an equivalent trigger until hydration and cancels speculative work', async () => {
    const preload = vi.fn(() => Promise.resolve())
    const stop = vi.fn()
    const cancel = vi.fn()
    let hydrate!: () => void
    const setup = vi.fn((fire: () => void) => {
      hydrate = fire
      return stop
    })
    const request = createTrigger(({ fire }) => setup(fire))
    const warm = createTrigger(() => cancel)
    function Boundary() {
      return (
        <InternalHydrate
          when={onTrigger(request())}
          prefetch={warm()}
          p={preload}
        >
          <InteractiveChild />
        </InternalHydrate>
      )
    }

    const { container, root } = await hydrateFromServer(<Boundary />)
    try {
      await act(async () => root.render(<Boundary />))
      expect(setup).toHaveBeenCalledTimes(1)
      expect(preload).not.toHaveBeenCalled()
      expect(cancel).not.toHaveBeenCalled()
      await fireIntent(hydrate)
      expect(stop).toHaveBeenCalledTimes(1)
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(preload).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'true',
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('stops pending shared prefetch when a visible boundary hydrates', async () => {
    const show = mockVisibility()
    const cancel = vi.fn()
    const pending = createTrigger(() => cancel)
    await renderAsync(
      <InternalHydrate
        when={visible()}
        prefetch={pending()}
        p={vi.fn()}
        fallback="loading"
      >
        <InteractiveChild />
      </InternalHydrate>,
    )
    expect(cancel).not.toHaveBeenCalled()
    expect(screen.getByText('loading')).toBeDefined()
    await fireIntent(show)
    expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
      'true',
    )
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('prefetches only once and stops the other subscriptions without hydrating', async () => {
    const cancel = vi.fn()
    const pending = createTrigger(() => cancel)
    const preload = vi.fn(() => Promise.resolve())
    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={any(pending(), any(interaction(), mount()))}
        p={preload}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )
    try {
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(preload).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )
      await fireIntent(() => fireEvent.click(getMarker()))
      expect(preload).toHaveBeenCalledTimes(1)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('lets procedural prefetch wait for shared triggers or the hydration request', async () => {
    const cancel = vi.fn()
    const pending = createTrigger(() => cancel)
    const reasons: Array<string> = []
    const { container, root } = await hydrateFromServer(
      <Hydrate
        when={interaction()}
        split={false}
        prefetch={async ({ waitFor }) => {
          reasons.push(await waitFor(mount()))
          reasons.push(
            await waitFor(any(pending(), interaction({ events: 'keyup' }))),
          )
        }}
      >
        <InteractiveChild />
      </Hydrate>,
    )
    try {
      expect(reasons).toEqual(['prefetch'])
      await fireIntent(() => fireEvent.click(getMarker()))
      expect(reasons).toEqual(['prefetch', 'hydrate'])
      expect(cancel).toHaveBeenCalledTimes(1)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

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

  it.each([
    () => interaction({ events: 'click' }),
    onTrigger(
      any(
        interaction({ events: 'keyup' }),
        any(condition(false), interaction({ events: 'click' })),
      ),
    ),
  ])(
    'replays an interaction captured before the Hydrate component hydrates (%#)',
    async (when) => {
      vi.stubGlobal('window', undefined)
      const html = renderToString(
        <Hydrate when={when}>
          <InteractiveChild />
        </Hydrate>,
      )
      vi.unstubAllGlobals()

      if (typeof when !== 'function') {
        expect(html).toContain(
          'data-ts-hydrate-interaction-events="keyup click"',
        )
      }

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
          expect(
            screen.getByTestId('child').getAttribute('data-hydrated'),
          ).toBe('true'),
        )
        await waitFor(() =>
          expect(screen.getByTestId('child').textContent).toBe('1'),
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it.each([
    interaction(),
    onTrigger(any(mount(), interaction({ events: 'click' }))),
  ])(
    'replays clicks during awaited prefetch after hydration was requested (%#)',
    async (when) => {
      let release!: () => void
      const pending = new Promise<void>((resolve) => {
        release = resolve
      })
      const { container, root } = await hydrateFromServer(
        <Hydrate when={when} prefetch={() => pending}>
          <InteractiveChild />
        </Hydrate>,
      )
      try {
        await fireIntent(() => fireEvent.pointerEnter(getMarker()))
        const click = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
        })
        await fireIntent(() => screen.getByTestId('child').dispatchEvent(click))
        expect(click.defaultPrevented).toBe(true)
        expect(screen.getByTestId('child').textContent).toBe('0')
        await act(async () => release())
        await waitFor(() =>
          expect(screen.getByTestId('child').textContent).toBe('1'),
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it('surfaces a procedural prefetch rejection while hydration waits', async () => {
    const pending = createControlledPromise<void>()
    const onHydrated = vi.fn()
    const { container, root } = await hydrateFromServer(
      <Hydrate
        when={interaction()}
        prefetch={() => pending}
        onHydrated={onHydrated}
      >
        <InteractiveChild />
      </Hydrate>,
    )
    try {
      await fireIntent(() => fireEvent.pointerEnter(getMarker()))
      const error = new Error('prefetch failed')
      await expect(act(async () => pending.reject(error))).rejects.toBe(error)
      expect(onHydrated).not.toHaveBeenCalled()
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

  it.each([
    condition,
    (ready: boolean) => onTrigger(any(condition(ready), interaction())),
  ])(
    'hydrates when a condition strategy changes after the initial render (%#)',
    async (strategy) => {
      function ConditionHarness() {
        const [ready, setReady] = React.useState(false)

        return (
          <>
            <button data-testid="ready" onClick={() => setReady(true)}>
              ready
            </button>
            <Hydrate when={strategy(ready)}>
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
          expect(
            screen.getByTestId('child').getAttribute('data-hydrated'),
          ).toBe('true'),
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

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
    const reasons: Array<string> = []
    const cancel = vi.fn()
    const pending = createTrigger(() => cancel)

    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction()}
        prefetch={async ({ signal, waitFor }) => {
          signals.push(signal)
          reasons.push(await waitFor(pending()))
        }}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(false)

    await unmountHydratedRoot(root, container)
    expect(signals[0]!.aborted).toBe(true)
    expect(reasons).toEqual(['abort'])
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])(
    'does not replay an abandoned click when a new root hydrates (nested: %s)',
    async (nested) => {
      const pending = createControlledPromise<void>()
      const app = (
        <Hydrate
          when={interaction({ events: 'click' })}
          prefetch={() => pending}
        >
          {nested ? (
            <Hydrate when={interaction({ events: 'click' })}>
              <InteractiveChild />
            </Hydrate>
          ) : (
            <InteractiveChild />
          )}
        </Hydrate>
      )
      const first = await hydrateFromServer(app)
      const button = screen.getByTestId('child')
      const staleClick = vi.fn()
      await fireIntent(() => fireEvent.click(button))
      const markers = first.container.querySelectorAll(hydrateIdSelector)
      for (const marker of markers) {
        marker.addEventListener('click', staleClick, true)
      }
      await unmountHydratedRoot(first.root, first.container)
      pending.resolve()

      const second = await hydrateFromServer(app)
      try {
        expect(getMarker().getAttribute(hydrateIdAttribute)).toBe(
          markers[0]!.getAttribute(hydrateIdAttribute),
        )
        await fireIntent(() => fireEvent.click(screen.getByTestId('child')))
        await waitFor(() =>
          expect(screen.getByTestId('child').textContent).toBe('1'),
        )
        expect(staleClick).not.toHaveBeenCalled()
      } finally {
        await unmountHydratedRoot(second.root, second.container)
      }
    },
  )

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

  it.each(['visible', 'composed'])(
    'keeps server content through a provider update before visibility (%s)',
    async (strategy) => {
      const when =
        strategy === 'visible'
          ? visible()
          : onTrigger(any(sharedVisible(), interaction()))
      const Context = React.createContext(0)
      let update!: () => void
      let show!: () => void
      function Provider({ children }: React.PropsWithChildren) {
        const [value, setValue] = React.useState(0)
        update = () => setValue(1)
        return <Context.Provider value={value}>{children}</Context.Provider>
      }
      function Child() {
        return <button>value {React.useContext(Context)}</button>
      }
      const hydrated = vi.fn()
      const { container, root } = await hydrateFromServer(
        <Provider>
          <Hydrate when={when} fallback="loading" onHydrated={hydrated}>
            <Child />
          </Hydrate>
        </Provider>,
        () => {
          show = mockVisibility()
        },
      )
      try {
        expect(hydrated).not.toHaveBeenCalled()
        const original = screen.getByRole('button')
        await act(async () => update())
        expect(screen.getByRole('button').textContent).toBe('value 0')
        if (strategy === 'visible') {
          expect(screen.getByRole('button')).toBe(original)
        }
        expect(hydrated).not.toHaveBeenCalled()
        await fireIntent(show)
        expect(screen.getByRole('button').textContent).toBe('value 1')
        expect(hydrated).toHaveBeenCalledOnce()
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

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
