import * as React from 'react'
import { renderToReadableStream, renderToString } from 'react-dom/server'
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

// Without focus in the document, jsdom's `:hover` matches every element
document.hasFocus = () => true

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

async function hydrateFromServer(ui: React.ReactElement) {
  const browserWindow = window
  vi.stubGlobal('window', undefined)
  const html = renderToString(ui)
  vi.stubGlobal('window', browserWindow)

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
  vi.unstubAllGlobals()
})

describe('Hydrate', () => {
  it.for([
    { name: 'visible', when: visible(), outer: load() },
    { name: 'load', when: load(), outer: visible() },
  ])(
    'streams nested $name fallbacks before suspended children',
    async ({ when, outer }, { signal }) => {
      const { resolve, SuspendingChild } = createSuspendingChild()
      vi.stubGlobal('window', undefined)
      const stream = await renderToReadableStream(
        <main>
          <Hydrate when={outer} fallback="outer">
            <Hydrate when={when} fallback={<em>pending</em>}>
              <SuspendingChild />
            </Hydrate>
            <Hydrate when={when} fallback={0}>
              <SuspendingChild />
            </Hydrate>
          </Hydrate>
        </main>,
        { signal },
      )
      let html = ''
      let shell = ''
      try {
        for await (const chunk of stream.pipeThrough(new TextDecoderStream())) {
          html += chunk
          if (!shell && html.includes('</main>')) {
            shell = html
            resolve()
          }
        }
      } finally {
        resolve()
      }
      const template = document.createElement('template')
      template.innerHTML = shell
      expect(template.content.querySelector('em')?.textContent).toBe('pending')
      expect(template.content.querySelector('main')?.textContent).toBe(
        'pending0',
      )
      expect(html.match(/data-testid="child"/g)).toHaveLength(2)
    },
  )

  it('hydrates nested static boundaries in place as each activates', async () => {
    const onOuterLoad = vi.fn()
    const onVisible = vi.fn()
    const onLoad = vi.fn()
    const onClick = vi.fn()
    function Child() {
      const id = React.useId()
      return (
        <button id={id} onClick={() => onClick(id)}>
          child
        </button>
      )
    }

    const app = (
      <Hydrate when={load()} onHydrated={onOuterLoad}>
        <Hydrate when={visible()} onHydrated={onVisible}>
          <Hydrate when={load()} onHydrated={onLoad}>
            <Child />
          </Hydrate>
        </Hydrate>
      </Hydrate>
    )
    vi.stubGlobal('window', undefined)
    const container = document.createElement('div')
    container.innerHTML = renderToString(app)
    vi.unstubAllGlobals()
    const button = container.querySelector('button')!
    const serverId = button.id
    expect(container.querySelector(hydrateIdSelector)).toBeNull()
    let intersect!: () => void
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(
          notify: (entries: Array<{ isIntersecting: boolean }>) => void,
        ) {
          intersect = () => notify([{ isIntersecting: true }])
        }
        observe() {}
        disconnect() {}
      },
    )

    const onRecoverableError = vi.fn()
    await act(async () => {
      render(app, { container, hydrate: true, onRecoverableError })
    })
    expect(onOuterLoad).toHaveBeenCalledTimes(1)
    expect(onVisible).not.toHaveBeenCalled()
    expect(onLoad).not.toHaveBeenCalled()
    await act(async () => intersect())

    expect(container.querySelector('button')).toBe(button)
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(onVisible).toHaveBeenCalledTimes(1)
    expect(onLoad).toHaveBeenCalledTimes(1)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledWith(serverId)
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

  it('notifies once when a fresh never mount commits its children', async () => {
    const { resolve, SuspendingChild } = createSuspendingChild()
    const onHydrated = vi.fn()
    const app = () => (
      <React.StrictMode>
        <Hydrate
          when={() => never()}
          split={false}
          fallback="Loading"
          onHydrated={() => onHydrated()}
        >
          <SuspendingChild />
        </Hydrate>
      </React.StrictMode>
    )

    const { rerender } = render(null)
    await act(async () => rerender(app()))
    expect(screen.queryByText('Loading')).not.toBeNull()
    expect(onHydrated).not.toHaveBeenCalled()

    await act(async () => resolve())
    expect(screen.getByTestId('child').textContent).toBe('child')
    expect(screen.queryByText('Loading')).toBeNull()
    expect(onHydrated).toHaveBeenCalledTimes(1)

    rerender(app())
    expect(onHydrated).toHaveBeenCalledTimes(1)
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

  it.each(['standalone', 'inside load()'])(
    'keeps initial never content inert until the boundary remounts (%s)',
    async (placement) => {
      const onHydrated = vi.fn()
      const app = (key: string, label: string) => {
        const boundary = (
          <Hydrate
            key={key}
            when={never()}
            fallback={<div data-testid="fallback">fallback</div>}
            onHydrated={onHydrated}
          >
            <span data-testid="label">{label}</span>
            <InteractiveChild key={label} />
          </Hydrate>
        )
        return placement === 'standalone' ? (
          boundary
        ) : (
          <Hydrate when={load()}>
            <span data-testid="parent">{label}</span>
            {boundary}
          </Hydrate>
        )
      }
      const { container, html, root } = await hydrateFromServer(
        app('first', 'Original'),
      )

      try {
        expect(html).toContain('data-testid="child"')
        expect(html).not.toContain('data-testid="fallback"')
        await act(async () => root.render(app('first', 'Updated')))
        if (placement === 'inside load()') {
          expect(screen.getByTestId('parent').textContent).toBe('Updated')
        }
        expect(screen.getByTestId('label').textContent).toBe('Original')
        expect(screen.queryByTestId('fallback')).toBeNull()

        await fireIntent(() => fireEvent.click(screen.getByTestId('child')))
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'false',
        )
        expect(screen.getByTestId('child').textContent).toBe('0')
        expect(onHydrated).not.toHaveBeenCalled()

        await act(async () => root.render(app('second', 'Updated')))
        expect(screen.getByTestId('label').textContent).toBe('Updated')
        fireEvent.click(screen.getByTestId('child'))
        expect(screen.getByTestId('child').textContent).toBe('1')
        expect(onHydrated).toHaveBeenCalledTimes(1)
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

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

describe('interactions while an island is not hydrated yet', () => {
  function Toolbar(props: { onAction: (action: string) => void }) {
    return (
      <div onClick={() => props.onAction('toolbar')}>
        <button onClick={() => props.onAction('delete')}>
          <span>x</span>
          <span data-testid="delete">Delete</span>
        </button>
        <button data-testid="cancel" onClick={() => props.onAction('cancel')}>
          Cancel
        </button>
        <input data-testid="input" />
      </div>
    )
  }

  // Suspends in the browser until `load` is called, like a split child.
  function createChunk() {
    let loaded = false
    let resolve!: () => void
    const promise = new Promise<void>((resolvePromise) => {
      resolve = resolvePromise
    })
    return {
      load: () =>
        act(async () => {
          loaded = true
          resolve()
        }),
      Chunk: (props: { children: React.ReactNode }) => {
        if (!loaded && typeof window !== 'undefined') {
          throw promise
        }
        return props.children
      },
    }
  }

  function press(element: Element) {
    fireEvent.pointerEnter(element)
    fireEvent.pointerDown(element)
    fireEvent.focusIn(element)
    fireEvent.click(element)
  }

  it.each([
    { name: 'default events', when: interaction() },
    {
      name: 'focusin and click',
      when: interaction({ events: ['focusin', 'click'] }),
    },
    { name: 'click', when: interaction({ events: 'click' }) },
    { name: 'pointerdown', when: interaction({ events: 'pointerdown' }) },
    { name: 'a function', when: () => interaction() },
  ])('replays each click once on its own button ($name)', async ({ when }) => {
    const { load, Chunk } = createChunk()
    const onAction = vi.fn()
    const { container, root } = await hydrateFromServer(
      <Hydrate when={when}>
        <Chunk>
          <Toolbar onAction={onAction} />
        </Chunk>
      </Hydrate>,
    )

    try {
      await fireIntent(() => press(screen.getByTestId('cancel')))
      await fireIntent(() => press(screen.getByTestId('delete')))
      expect(onAction).not.toHaveBeenCalled()

      await load()
      await waitFor(() =>
        expect(onAction.mock.calls.flat()).toEqual([
          'cancel',
          'toolbar',
          'delete',
          'toolbar',
        ]),
      )

      fireEvent.click(screen.getByTestId('cancel'))
      expect(onAction).toHaveBeenCalledTimes(6)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it.each([
    { name: 'interaction()', outer: interaction() },
    { name: 'idle()', outer: idle({ timeout: 60_000 }) },
    { name: 'condition(false)', outer: condition(false) },
  ])(
    'replays a click on an island nested in $name through both islands',
    async ({ outer }) => {
      const outerChunk = createChunk()
      const innerChunk = createChunk()
      const onAction = vi.fn()
      const { container, root } = await hydrateFromServer(
        <Hydrate when={outer}>
          <outerChunk.Chunk>
            <div onClick={() => onAction('outer')}>
              <Hydrate when={interaction({ events: 'click' })}>
                <innerChunk.Chunk>
                  <Toolbar onAction={onAction} />
                </innerChunk.Chunk>
              </Hydrate>
            </div>
          </outerChunk.Chunk>
        </Hydrate>,
      )

      try {
        await fireIntent(() => press(screen.getByTestId('cancel')))
        await outerChunk.load()
        expect(onAction).not.toHaveBeenCalled()

        await innerChunk.load()
        await waitFor(() =>
          expect(onAction.mock.calls.flat()).toEqual([
            'cancel',
            'toolbar',
            'outer',
          ]),
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it('hydrates an interaction() island in place', async () => {
    const { load, Chunk } = createChunk()
    const onAction = vi.fn()
    const { container, root } = await hydrateFromServer(
      <Hydrate when={interaction()}>
        <Chunk>
          <Toolbar onAction={onAction} />
        </Chunk>
      </Hydrate>,
    )

    try {
      const input = screen.getByTestId<HTMLInputElement>('input')
      await act(async () => {
        expect(fireEvent.pointerDown(input)).toBe(true)
        input.focus()
        input.value = 'typed'
      })
      await load()

      expect(screen.getByTestId('input')).toBe(input)
      expect(document.activeElement).toBe(input)
      expect(input.value).toBe('typed')
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it.each(['props', 'context'])(
    'replays a click after new %s replaced the pending server HTML',
    async (update) => {
      const { load, Chunk } = createChunk()
      const onAction = vi.fn()
      const Label = React.createContext('')
      function LabelledToolbar() {
        const label = React.useContext(Label)
        return <Toolbar onAction={(action) => onAction(label, action)} />
      }
      const renderIsland = () => (
        <Hydrate when={interaction()}>
          <Chunk>
            <LabelledToolbar />
          </Chunk>
        </Hydrate>
      )
      const island = renderIsland()
      const app = (label: string) => (
        <Label.Provider value={label}>
          {update === 'context' ? island : renderIsland()}
        </Label.Provider>
      )
      const { container, root } = await hydrateFromServer(app('first'))

      try {
        const cancel = screen.getByTestId('cancel')
        await fireIntent(() => press(cancel))
        await act(async () => root.render(app('second')))
        expect(cancel.isConnected).toBe(false)
        await fireIntent(() => press(screen.getByTestId('delete')))
        await load()

        await waitFor(() =>
          expect(onAction.mock.calls).toEqual([
            ['second', 'cancel'],
            ['second', 'toolbar'],
            ['second', 'delete'],
            ['second', 'toolbar'],
          ]),
        )
      } finally {
        await unmountHydratedRoot(root, container)
      }
    },
  )

  it('keeps a pressed copy of the server HTML until its click', async () => {
    const { load, Chunk } = createChunk()
    const onAction = vi.fn()
    const renderIsland = () => (
      <Hydrate when={interaction()}>
        <Chunk>
          <Toolbar onAction={onAction} />
        </Chunk>
      </Hydrate>
    )
    const { container, root } = await hydrateFromServer(renderIsland())

    try {
      const original = screen.getByTestId('cancel')
      await act(async () => root.render(renderIsland()))
      const copy = screen.getByTestId('cancel')
      expect(copy).not.toBe(original)

      await fireIntent(() => {
        fireEvent.pointerEnter(copy)
        fireEvent.pointerDown(copy)
      })
      await load()
      expect(screen.getByTestId('cancel')).toBe(copy)

      await fireIntent(() => fireEvent.click(copy))
      await waitFor(() =>
        expect(onAction.mock.calls.flat()).toEqual(['cancel', 'toolbar']),
      )
      expect(copy.isConnected).toBe(false)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('does not end a press with the replayed click of another island', async () => {
    const onAction = vi.fn()
    const renderIsland = (id: string, Chunk: typeof first.Chunk) => (
      <Hydrate when={interaction()}>
        <Chunk>
          <button data-testid={id} onClick={() => onAction(id)} />
        </Chunk>
      </Hydrate>
    )
    const first = createChunk()
    const second = createChunk()
    const firstIsland = renderIsland('first', first.Chunk)
    const renderApp = () => (
      <>
        {firstIsland}
        {renderIsland('second', second.Chunk)}
      </>
    )
    const { container, root } = await hydrateFromServer(renderApp())

    try {
      // Only the second island has a copy that gets replaced
      await act(async () => root.render(renderApp()))
      await fireIntent(() => press(screen.getByTestId('first')))
      const pressed = screen.getByTestId('second')
      await fireIntent(() => fireEvent.pointerDown(pressed))

      await first.load()
      expect(onAction.mock.calls.flat()).toEqual(['first'])
      await second.load()
      expect(screen.getByTestId('second')).toBe(pressed)

      await fireIntent(() => fireEvent.click(pressed))
      await waitFor(() =>
        expect(onAction.mock.calls.flat()).toEqual(['first', 'second']),
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it.each([
    { name: 'default events', when: interaction() },
    { name: 'click', when: interaction({ events: 'click' }) },
  ])('focuses a clicked input that got replaced ($name)', async ({ when }) => {
    const { load, Chunk } = createChunk()
    const onFocus = vi.fn()
    const renderIsland = () => (
      <Hydrate when={when}>
        <Chunk>
          <input data-testid="input" onFocus={onFocus} />
        </Chunk>
      </Hydrate>
    )
    const { container, root } = await hydrateFromServer(renderIsland())

    try {
      await act(async () => root.render(renderIsland()))
      const copy = screen.getByTestId('input')
      await fireIntent(() => {
        fireEvent.pointerDown(copy)
        copy.focus()
        fireEvent.click(copy)
      })
      await load()

      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByTestId('input')),
      )
      expect(copy.isConnected).toBe(false)
      expect(onFocus).toHaveBeenCalledTimes(1)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('leaves a click that opens a link in a new tab to the browser', async () => {
    const { load, Chunk } = createChunk()
    const onClick = vi.fn()
    const { container, root } = await hydrateFromServer(
      <Hydrate when={interaction({ events: 'click' })}>
        <Chunk>
          <a href="#link" data-testid="link" onClick={onClick}>
            link
          </a>
          <InteractiveChild />
        </Chunk>
      </Hydrate>,
    )

    try {
      const link = screen.getByTestId('link')
      await fireIntent(() =>
        expect(fireEvent.click(link, { metaKey: true })).toBe(true),
      )
      await load()
      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
      expect(onClick).not.toHaveBeenCalled()
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it('leaves the fallback of a client-only mount interactive', async () => {
    const { Chunk } = createChunk()
    const onCancel = vi.fn()
    await renderAsync(
      <Hydrate
        when={interaction()}
        fallback={
          <button data-testid="cancel" onClick={onCancel}>
            Cancel
          </button>
        }
      >
        <Chunk>child</Chunk>
      </Hydrate>,
    )

    fireEvent.click(screen.getByTestId('cancel'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it.each([
    { name: 'never()', when: never() },
    { name: '() => never()', when: () => never() },
  ])('leaves links in $name to the browser', async ({ when }) => {
    const { container, root } = await hydrateFromServer(
      <Hydrate when={when}>
        <a href="#one" data-testid="link">
          link
        </a>
        <Hydrate when={interaction()}>
          <a href="#two" data-testid="nested-link">
            nested link
          </a>
        </Hydrate>
      </Hydrate>,
    )

    try {
      expect(fireEvent.click(screen.getByTestId('link'))).toBe(true)
      expect(fireEvent.click(screen.getByTestId('nested-link'))).toBe(true)
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })

  it.each([
    { name: 'load', when: () => load() },
    { name: 'visible', when: () => visible() },
  ])('hands clicks to a function that returns $name()', async ({ when }) => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private notify: (entries: Array<unknown>) => void) {}
        observe() {
          this.notify([{ isIntersecting: true }])
        }
        disconnect() {}
      },
    )
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onAction = vi.fn()
    const { container, root } = await hydrateFromServer(
      <Hydrate when={when}>
        <Toolbar onAction={onAction} />
      </Hydrate>,
    )

    try {
      expect(consoleError).not.toHaveBeenCalled()
      fireEvent.click(screen.getByTestId('cancel'))
      expect(onAction.mock.calls.flat()).toEqual(['cancel', 'toolbar'])
    } finally {
      consoleError.mockRestore()
      await unmountHydratedRoot(root, container)
    }
  })

  it('prefetches on an interaction that does not hydrate the island', async () => {
    const preload = vi.fn(() => Promise.resolve())
    const { container, root } = await hydrateFromServer(
      <InternalHydrate
        when={interaction({ events: 'click' })}
        prefetch={interaction({ events: 'focusin' })}
        p={preload}
      >
        <InteractiveChild />
      </InternalHydrate>,
    )

    try {
      await fireIntent(() => fireEvent.focusIn(screen.getByTestId('child')))
      expect(preload).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        'false',
      )
    } finally {
      await unmountHydratedRoot(root, container)
    }
  })
})
