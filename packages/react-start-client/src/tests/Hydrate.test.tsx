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
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/react-router'
import { hydrateIdAttribute } from '@tanstack/start-client-core/hydration/constants'
import { Hydrate } from '../Hydrate'
import {
  condition,
  idle,
  interaction,
  load,
  media,
  never,
  prepare,
  visible,
} from '../hydration'
import type { HydrateProps, HydrationPrefetchStrategy } from '../Hydrate'
import type { ControlledPromise } from '@tanstack/react-router'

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

async function streamThroughShell(
  ui: React.ReactNode,
  signal: AbortSignal,
  resolve: () => void,
) {
  vi.stubGlobal('window', undefined)
  const stream = await renderToReadableStream(<main>{ui}</main>, { signal })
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
  return { html, shell }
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
  const clientWindow = window
  vi.stubGlobal('window', undefined)
  const html = renderToString(ui)
  vi.stubGlobal('window', clientWindow)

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

async function mountDeferred(ui: React.ReactElement) {
  const { container, root } = await hydrateFromServer(ui)
  onTestFinished(() => unmountHydratedRoot(root, container))
  return root
}

function resolvePreparation(work: ControlledPromise<void>) {
  return act(() => {
    work.resolve()
    return work
  })
}

function expectInteractiveChild() {
  fireEvent.click(screen.getByTestId('child'))
  expect(screen.getByTestId('child').textContent).toBe('1')
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Hydrate', () => {
  it('streams a suspended generic child without showing either fallback', async ({
    signal,
  }) => {
    const { resolve, SuspendingChild } = createSuspendingChild()
    const { html, shell } = await streamThroughShell(
      <React.Suspense fallback="outer">
        <Hydrate when={idle()} fallback="client">
          <SuspendingChild />
        </Hydrate>
      </React.Suspense>,
      signal,
      resolve,
    )
    expect(shell).toContain('data-ts-hydrate-when="idle"')
    expect(shell).not.toMatch(/outer|client|data-testid="child"/)
    expect(html).toContain('data-testid="child"')
  })

  it.for([
    { name: 'visible', when: visible(), outer: load() },
    { name: 'load', when: load(), outer: visible() },
  ])(
    'streams nested $name fallbacks before suspended children',
    async ({ when, outer }, { signal }) => {
      const { resolve, SuspendingChild } = createSuspendingChild()
      const { html, shell } = await streamThroughShell(
        <Hydrate when={outer} fallback="outer">
          <Hydrate when={when} fallback={<em>pending</em>}>
            <SuspendingChild />
          </Hydrate>
          <Hydrate when={when} fallback={0}>
            <SuspendingChild />
          </Hydrate>
        </Hydrate>,
        signal,
        resolve,
      )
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
      expect(html).toContain('data-ts-hydrate-interaction-events="dblclick"')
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
      expect(markers[0]!.getAttribute(hydrateIdAttribute)).toMatch(
        /^shared-boundary.+/,
      )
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

  it.each(['plain', 'prepared', 'nested', 'static prepared'])(
    'replays a click captured before Hydrate mounts (%s)',
    async (kind) => {
      const prepared = kind === 'prepared' || kind === 'static prepared'
      const when = () => interaction({ events: 'click' })
      const work = createControlledPromise<void>()
      const buttonBoundary = (
        <Hydrate
          when={kind === 'static prepared' ? when() : when}
          prefetch={prepared ? prepare(() => work) : undefined}
        >
          <InteractiveChild />
        </Hydrate>
      )
      const ui =
        kind === 'nested' ? (
          <Hydrate when={condition(false)}>{buttonBoundary}</Hydrate>
        ) : (
          buttonBoundary
        )
      vi.stubGlobal('window', undefined)
      const html = renderToString(ui)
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
          root = hydrateRoot(container, ui)
          await Promise.resolve()
        })

        if (prepared) {
          expect(
            screen.getByTestId('child').getAttribute('data-hydrated'),
          ).toBe('false')
          expect(screen.getByTestId('child').textContent).toBe('0')
          await resolvePreparation(work)
        }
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
    { trigger: 'media', when: media('all'), required: true },
    { trigger: 'media', when: media('all'), required: false },
    { trigger: 'condition', when: condition(true), required: true },
  ])(
    'honors prefetch when $trigger matches immediately (required: $required)',
    async ({ when, required }) => {
      vi.stubGlobal('matchMedia', () =>
        Object.assign(new EventTarget(), { matches: true }),
      )
      const work = createControlledPromise<void>()
      const reasons: Array<string> = []
      await mountDeferred(
        <Hydrate
          when={when}
          split={false}
          prefetch={prepare(async ({ waitFor }) => {
            reasons.push(await waitFor(interaction()))
            if (required) {
              await work
            } else {
              void work
            }
          })}
        >
          <InteractiveChild />
        </Hydrate>,
      )
      expect(reasons).toEqual(['hydrate'])
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        String(!required),
      )
      await resolvePreparation(work)
      expectInteractiveChild()
    },
  )

  it('preserves input and nested gates while matching preparation is pending', async () => {
    const work = createControlledPromise<void>()
    const ready = vi.fn(() => true)
    const prepareWork = vi.fn(() => work)
    const onInner = vi.fn()
    const onClick = vi.fn()
    const onHydrated = vi.fn()
    function StatusButton({ status }: { status: string }) {
      const id = React.useId()
      return (
        <button id={id} onClick={() => onClick(status, id)}>
          Check status
        </button>
      )
    }

    function Parent() {
      const [status, setStatus] = React.useState('idle')
      return (
        <>
          <span>{status}</span>
          <Hydrate
            when={condition(ready)}
            onHydrated={() => onHydrated(status)}
            prefetch={prepare(() => {
              setStatus('loading')
              return prepareWork()
            })}
          >
            <input defaultValue="server" />
            <StatusButton status={status} />
            <Hydrate when={condition(false)} onHydrated={onInner}>
              <InteractiveChild />
            </Hydrate>
          </Hydrate>
        </>
      )
    }
    const ui = <Parent />
    vi.stubGlobal('window', undefined)
    const html = renderToString(ui)
    vi.unstubAllGlobals()
    expect(ready).not.toHaveBeenCalled()
    expect(prepareWork).not.toHaveBeenCalled()
    expect(onHydrated).not.toHaveBeenCalled()
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = html
    const input = container.querySelector('input')!
    const button = container.querySelector('button')!
    const serverId = button.id
    input.value = 'typed'
    const onRecoverableError = vi.fn()
    const root = await act(async () =>
      hydrateRoot(container, ui, { onRecoverableError }),
    )
    onTestFinished(() => unmountHydratedRoot(root, container))
    expect(ready).toHaveBeenCalled()
    expect(prepareWork).toHaveBeenCalledTimes(1)
    expect(container.querySelector('input')).toBe(input)
    await resolvePreparation(work)
    expect(container.querySelector('input')).toBe(input)
    expect(input.value).toBe('typed')
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(onInner).not.toHaveBeenCalled()
    expect(onHydrated.mock.calls).toEqual([['loading']])
    expect(container.querySelector('button')).toBe(button)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledWith('loading', serverId)
  })

  it('captures a click after pointer intent updates preparation status', async () => {
    const work = createControlledPromise<void>()
    function Parent() {
      const [status, setStatus] = React.useState('idle')
      return (
        <>
          <span>{status}</span>
          <Hydrate
            when={interaction()}
            prefetch={prepare(async ({ waitFor }) => {
              await waitFor(interaction({ events: 'dblclick' }))
              setStatus('loading')
              await work
            })}
          >
            <InteractiveChild />
          </Hydrate>
        </>
      )
    }
    await mountDeferred(<Parent />)
    await fireIntent(() => fireEvent.pointerEnter(getMarker()))
    expect(screen.getByText('loading')).toBeDefined()
    expect(fireEvent.click(screen.getByTestId('child'))).toBe(false)
    expect(screen.getByTestId('child').textContent).toBe('0')
    await resolvePreparation(work)
    await waitFor(() =>
      expect(screen.getByTestId('child').textContent).toBe('1'),
    )
  })

  it('keeps nested intent received while a matching parent prepares', async () => {
    const work = createControlledPromise<void>()
    await mountDeferred(
      <Hydrate when={condition(true)} prefetch={prepare(() => work)}>
        <Hydrate when={interaction()}>
          <InteractiveChild />
        </Hydrate>
      </Hydrate>,
    )
    await fireIntent(() => fireEvent.pointerEnter(screen.getByTestId('child')))
    await resolvePreparation(work)
    expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
      'true',
    )
    expectInteractiveChild()
  })

  it.each(['resolve', 'reject'] as const)(
    'ignores stale prefetch %s when an Activity reconnects after intent',
    async (outcome) => {
      const first = createControlledPromise<void>()
      const current = createControlledPromise<void>()
      const onHydrated = vi.fn()
      const signals: Array<AbortSignal> = []
      const boundary = (
        <Hydrate
          when={interaction()}
          onHydrated={onHydrated}
          prefetch={prepare(({ signal }) => {
            signals.push(signal)
            return signals.length === 1 ? first : current
          })}
        >
          <InteractiveChild />
        </Hydrate>
      )
      const app = (mode: 'visible' | 'hidden') => (
        <React.Activity mode={mode}>{boundary}</React.Activity>
      )
      const root = await mountDeferred(app('visible'))
      await fireIntent(() => fireEvent.pointerEnter(getMarker()))
      await act(() => root.render(app('hidden')))
      expect(signals[0]!.aborted).toBe(true)
      await act(() => root.render(app('visible')))
      expect(signals).toHaveLength(2)
      await act(() => {
        if (outcome === 'resolve') {
          first.resolve()
        } else {
          first.reject(new Error('stale prefetch'))
        }
      })
      expect(onHydrated).not.toHaveBeenCalled()
      await resolvePreparation(current)
      expect(onHydrated).toHaveBeenCalledTimes(1)
      expectInteractiveChild()
      await act(() => root.render(app('hidden')))
      await act(() => root.render(app('visible')))
      expect(signals).toHaveLength(2)
    },
  )

  it.each(['suspended', 'committed', 'condition'])(
    'only waits for committed prefetch (%s)',
    async (update) => {
      const suspended = update === 'suspended'
      const when = interaction()
      const work = createControlledPromise<void>()
      const prefetch = vi.fn(() => work)
      const { SuspendingChild } = createSuspendingChild()
      const app = (updated: boolean) => (
        <>
          <Hydrate
            when={update === 'condition' ? condition(updated) : when}
            prefetch={updated ? prepare(prefetch) : undefined}
          >
            <InteractiveChild />
          </Hydrate>
          {updated && suspended && <SuspendingChild />}
        </>
      )
      const root = await mountDeferred(app(false))
      if (suspended) {
        await act(() => React.startTransition(() => root.render(app(true))))
      } else {
        await act(() => root.render(app(true)))
      }
      if (update !== 'condition') {
        await fireIntent(() => fireEvent.pointerEnter(getMarker()))
      }
      expect(prefetch).toHaveBeenCalledTimes(suspended ? 0 : 1)
      expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
        String(suspended),
      )
      await resolvePreparation(work)
      expectInteractiveChild()
    },
  )

  it('starts inline preparation with the latest committed props', async () => {
    const prepared: Array<number> = []
    function Parent() {
      const [value, setValue] = React.useState(0)
      React.useLayoutEffect(() => setValue(1), [])
      return (
        <Hydrate
          when={interaction()}
          prefetch={prepare(() => {
            prepared.push(value)
          })}
        >
          <span>{value}</span>
        </Hydrate>
      )
    }
    await mountDeferred(<Parent />)
    await fireIntent(() => fireEvent.pointerEnter(getMarker()))
    expect(prepared).toEqual([1])
    expect(screen.getByText('1')).toBeDefined()
  })

  it('isolates cancellation when two boundaries share a preparation', async () => {
    const reasons: Array<string> = []
    const shared = prepare(async ({ waitFor }) => {
      reasons.push(await waitFor(interaction({ events: 'dblclick' })))
    })
    const app = (showFirst: boolean) => (
      <>
        {showFirst && (
          <Hydrate when={interaction()} prefetch={shared}>
            <span>First</span>
          </Hydrate>
        )}
        <Hydrate when={interaction()} prefetch={shared}>
          <InteractiveChild />
        </Hydrate>
      </>
    )
    const root = await mountDeferred(app(true))
    await act(() => root.render(app(false)))
    expect(reasons).toEqual(['abort'])
    await fireIntent(() => fireEvent.pointerEnter(getMarker()))
    expect(reasons).toEqual(['abort', 'hydrate'])
    expectInteractiveChild()
  })

  it('surfaces a rejection from the active prefetch after intent', async () => {
    const work = createControlledPromise<void>()
    const error = new Error('prefetch failed')
    await mountDeferred(
      <Hydrate when={interaction()} prefetch={prepare(() => work)}>
        <InteractiveChild />
      </Hydrate>,
    )
    await fireIntent(() => fireEvent.pointerEnter(getMarker()))
    await expect(act(() => work.reject(error))).rejects.toBe(error)
  })

  it.each([true, false])(
    'does not start new work after activation (immediate: %s)',
    async (immediate) => {
      const work = createControlledPromise<void>()
      const when = immediate ? condition(true) : interaction()
      const prefetch = vi.fn(() => work)
      const app = (enabled: boolean) => (
        <Hydrate when={when} prefetch={enabled ? prepare(prefetch) : undefined}>
          <InteractiveChild />
        </Hydrate>
      )
      const root = await mountDeferred(app(!immediate))
      if (!immediate) {
        await fireIntent(() => fireEvent.pointerEnter(getMarker()))
        await act(async () => {
          root.render(app(false))
          await Promise.resolve()
        })
        await act(() => work.reject(new Error('abandoned')))
      }
      expectInteractiveChild()
      await act(() => root.render(app(true)))
      expect(prefetch).toHaveBeenCalledTimes(immediate ? 0 : 1)
    },
  )

  it('does not delay a fresh client mount for required prefetch', async () => {
    const work = createControlledPromise<void>()
    const reasons: Array<string> = []
    await renderAsync(
      <Hydrate
        when={interaction()}
        prefetch={prepare(async ({ waitFor }) => {
          reasons.push(await waitFor(interaction()))
          await work
        })}
      >
        <InteractiveChild />
      </Hydrate>,
    )
    expect(reasons).toEqual(['hydrate'])
    expectInteractiveChild()
    await act(() => work.resolve())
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
        prefetch={prepare(async ({ waitFor, preload }) => {
          waitReasons.push(await waitFor(neverPrefetches))
          await preload()
          await prefetchBlocker
        })}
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
    const abortedAtStart: Array<boolean> = []
    const neverPrefetches = {
      _t: 'idle',
      _s: () => () => {},
    } as HydrationPrefetchStrategy<'idle'>

    const { container, root } = await hydrateFromServer(
      <React.StrictMode>
        <Hydrate
          when={interaction()}
          prefetch={prepare(async ({ waitFor, signal }) => {
            abortedAtStart.push(signal.aborted)
            waitReasons.push(await waitFor(neverPrefetches))
          })}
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
      expect(abortedAtStart).not.toContain(true)
      await waitFor(() =>
        expect(screen.getByTestId('child').getAttribute('data-hydrated')).toBe(
          'true',
        ),
      )
      fireEvent.click(screen.getByTestId('child'))
      expect(screen.getByTestId('child').textContent).toBe('1')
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
        prefetch={prepare(() => {
          void prefetchBlocker
        })}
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
        prefetch={prepare(({ signal }) => {
          signals.push(signal)
          return new Promise<void>(() => {})
        })}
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
