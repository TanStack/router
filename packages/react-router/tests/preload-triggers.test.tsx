import * as React from 'react'
import { flushSync } from 'react-dom'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  RouterContextProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultParseSearch,
  lazyFn,
  lazyRouteComponent,
} from '../src'
import { Link } from '../src/future'
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
  intent,
  media,
  mount,
  preloadPlan,
  touchStart,
  visible,
  whileVisible,
} from '../src/triggers'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(defaultPreloadPlan?: ReturnType<typeof preloadPlan>) {
  const root = createRootRoute()
  const beforeLoad = vi.fn()
  const loader = vi.fn(({ params }: { params: { id: string } }) => params.id)
  const importer = vi.fn(async () => ({ loader }))
  const componentPreload = vi.fn(async () => {})
  const product = createRoute({
    getParentRoute: () => root,
    path: '/products/$id',
    beforeLoad,
    loader: lazyFn(importer, 'loader'),
    component: Object.assign(() => null, { preload: componentPreload }),
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: root.addChildren([product]),
    defaultPreloadPlan,
  })
  return { router, loader, importer, beforeLoad, componentPreload }
}

test.each(['explicit', 'router default'] as const)(
  'a shared %s intent plan preloads only the hovered product after its delay',
  async (source) => {
    vi.useFakeTimers()
    const plan = preloadPlan({ data: intent({ delay: 50 }) })
    const { router, beforeLoad, loader } = setup(
      source === 'router default' ? plan : undefined,
    )
    render(
      <RouterContextProvider router={router}>
        {['1', '2', '3'].map((id) => (
          <Link
            key={id}
            to="/products/$id"
            params={{ id }}
            {...(source === 'explicit' ? { preload: plan } : {})}
          >
            Product {id}
          </Link>
        ))}
      </RouterContextProvider>,
    )
    fireEvent.pointerOver(screen.getByRole('link', { name: 'Product 2' }), {
      pointerType: 'mouse',
    })
    await vi.advanceTimersByTimeAsync(49)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    const product = expect.objectContaining({ params: { id: '2' } })
    expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(product)
    expect(loader).toHaveBeenCalledExactlyOnceWith(product)
    await vi.runAllTimersAsync()
    expect(beforeLoad).toHaveBeenCalledOnce()
    expect(loader).toHaveBeenCalledOnce()
  },
)

test('data triggers reuse a fixed Link destination without stringifying again', async () => {
  const { router, loader } = setup()
  const stringifySearch = vi.fn(router.options.stringifySearch)
  router.update({ stringifySearch })
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        search={{}}
        preload={preloadPlan({ data: focus() })}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  expect(link.getAttribute('href')).toBe('/products/1')
  stringifySearch.mockClear()
  fireEvent.focus(link)
  await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())
  expect(stringifySearch).not.toHaveBeenCalled()
})

test('one idle wakeup warms a shared route once without merging data across params', async () => {
  const request = vi.fn<(callback: IdleRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const { router, importer, loader, componentPreload, beforeLoad } = setup(
    preloadPlan({
      code: idle(),
      data: hover(),
    }),
  )
  render(
    <RouterContextProvider router={router}>
      {Array.from({ length: 100 }, (_, id) => (
        <Link key={id} to="/products/$id" params={{ id: String(id) }}>
          {id}
        </Link>
      ))}
    </RouterContextProvider>,
  )
  expect(request).toHaveBeenCalledOnce()
  expect(importer).not.toHaveBeenCalled()
  await act(async () => {
    request.mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 50 })
  })
  expect(componentPreload).toHaveBeenCalledOnce()
  expect(importer).toHaveBeenCalledOnce()
  expect(loader).not.toHaveBeenCalled()
  expect(beforeLoad).not.toHaveBeenCalled()
  const links = screen.getAllByRole('link')
  fireEvent.pointerOver(links[0]!)
  fireEvent.pointerOver(links[1]!)
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
  expect(loader.mock.calls.map(([ctx]) => ctx.params.id)).toEqual(['0', '1'])
  // Normal calls still invoke their importer; the module cache owns reuse.
  expect(importer).toHaveBeenCalledTimes(3)
})

test('an idle batch reports each failed split loader once and retries on the next wakeup', async () => {
  const request = vi.fn<(callback: IdleRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const root = createRootRoute()
  const routes = ['products', 'profiles'].map((path) => {
    const error = new Error(path)
    const importer = vi
      .fn(async () => ({ loader: () => path }))
      .mockRejectedValueOnce(error)
    return {
      error,
      importer,
      route: createRoute({
        getParentRoute: () => root,
        path: `${path}/$id`,
        loader: lazyFn(importer, 'loader'),
      }),
    }
  })
  const router = createRouter({
    routeTree: root.addChildren(routes.map(({ route }) => route)),
    history: createMemoryHistory(),
  })
  const plan = preloadPlan({ code: idle() })
  try {
    for (const id of [1, 2]) {
      const view = render(
        <RouterContextProvider router={router}>
          {['/products/1', '/products/2', '/profiles/1', '/profiles/2'].map(
            (to) => (
              <Link key={to} to={to} preload={plan} />
            ),
          )}
        </RouterContextProvider>,
      )
      await act(async () => {
        request.mock.calls[id - 1]![0]({
          didTimeout: false,
          timeRemaining: () => 50,
        })
      })
      for (const { error, importer } of routes) {
        expect(importer).toHaveBeenCalledTimes(id)
        expect(
          warn.mock.calls.filter(([value]) => value === error),
        ).toHaveLength(1)
      }
      view.unmount()
    }
  } finally {
    warn.mockRestore()
  }
})

test('the same trigger can switch from code warming to a full preload', async () => {
  const { router, loader, importer, beforeLoad } = setup()
  const app = (data: boolean) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan(
          data ? { data: any(focus(), focus()) } : { code: focus() },
        )}
      />
    </RouterContextProvider>
  )
  const { rerender } = render(app(false))
  const link = screen.getByRole('link')
  fireEvent.focus(link)
  await vi.waitFor(() => expect(importer).toHaveBeenCalledOnce())
  expect(loader).not.toHaveBeenCalled()
  rerender(app(true))
  fireEvent.focus(link)
  await vi.waitFor(() =>
    expect(loader).toHaveBeenCalledWith(
      expect.objectContaining({ preload: true }),
    ),
  )
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('intent shares a dwell across focus and pointer events and cancels on blur', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const app = (delay: number) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({ data: intent({ delay }) })}
      />
    </RouterContextProvider>
  )
  const view = render(app(50))
  const link = screen.getByRole('link')
  fireEvent.pointerOver(link)
  fireEvent.focus(link)
  fireEvent.blur(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).not.toHaveBeenCalled()
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(25)
  view.rerender(app(50))
  fireEvent.pointerOver(link)
  await vi.advanceTimersByTimeAsync(25)
  expect(beforeLoad).toHaveBeenCalledOnce()
  fireEvent.focus(link)
  view.rerender(app(100))
  await vi.advanceTimersByTimeAsync(100)
  expect(beforeLoad).toHaveBeenCalledOnce()
  fireEvent.touchStart(link)
  expect(beforeLoad).toHaveBeenCalledTimes(2)
})

test('moving a trigger from code to data cancels the old wait and runs the new action', async () => {
  vi.useFakeTimers()
  const { router, loader, importer } = setup()
  const delayed = focus({ delay: 50 })
  const app = (target: 'code' | 'data') => (
    <RouterContextProvider router={router}>
      <Link to="/products/1" preload={preloadPlan({ [target]: delayed })} />
    </RouterContextProvider>
  )
  const view = render(app('code'))
  const link = screen.getByRole('link')
  fireEvent.focus(link)
  view.rerender(app('data'))
  await vi.advanceTimersByTimeAsync(50)
  expect(importer).not.toHaveBeenCalled()
  fireEvent.blur(link)
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(loader).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ preload: true }),
  )
})

test('inline triggers keep their own timers across real rerenders', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad, importer } = setup()
  const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
    const timer = setTimeout(fire, ms)
    return () => clearTimeout(timer)
  })
  const app = (label: string, delay: number) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          code: after({ ms: 500 }),
          data: any(hover({ delay }), focus()),
        })}
      >
        {label}
      </Link>
    </RouterContextProvider>
  )
  const { rerender } = render(app('first', 80))
  fireEvent.pointerOver(screen.getByRole('link'))
  await vi.advanceTimersByTimeAsync(60)
  rerender(app('second', 80))
  expect(beforeLoad).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(20)
  expect(beforeLoad).toHaveBeenCalledOnce()
  rerender(app('third', 120))
  await vi.advanceTimersByTimeAsync(420)
  // A full preload and the original timer both imported the loader.
  expect(importer).toHaveBeenCalledTimes(2)
})

test('changing a focus delay keeps the pending hover without another pointer event', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const app = (delay: number) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          data: any(hover({ delay: 80 }), focus({ delay })),
        })}
      />
    </RouterContextProvider>
  )
  const view = render(app(50))
  fireEvent.pointerOver(screen.getByRole('link'))
  await vi.advanceTimersByTimeAsync(60)
  view.rerender(app(100))
  expect(beforeLoad).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(20)
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('a custom host composes events and cancels stale work', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup(preloadPlan({ data: intent() }))
  const StoreLink = React.forwardRef<
    HTMLAnchorElement,
    React.ComponentPropsWithoutRef<'a'>
  >((props, ref) => <a {...props} ref={ref} />)
  const app = (id: string) => (
    <RouterContextProvider router={router}>
      <Link
        as={StoreLink}
        to={`/products/${id}`}
        preload={preloadPlan({ data: intent({ delay: 50 }) })}
        onFocus={(event) => event.preventDefault()}
      >
        {id}
      </Link>
    </RouterContextProvider>
  )
  const { rerender } = render(app('1'))
  const link = screen.getByRole('link')
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).not.toHaveBeenCalled()
  fireEvent.pointerOver(link)
  rerender(app('2'))
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).not.toHaveBeenCalled()
  fireEvent.pointerOver(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).toHaveBeenCalledWith(
    expect.objectContaining({ params: { id: '2' } }),
  )
})

test('changing host handlers preserves the dwell and uses the latest cancellation', async () => {
  vi.useFakeTimers()
  const { router } = setup()
  const preload = vi.spyOn(router, 'preloadRoute')
  const plan = preloadPlan({ data: intent({ delay: 50 }) })
  const app = (onFocus?: React.FocusEventHandler<HTMLAnchorElement>) => (
    <RouterContextProvider router={router}>
      <Link to="/products/1" preload={plan} onFocus={onFocus} />
    </RouterContextProvider>
  )
  const prevent = vi.fn((event: React.FocusEvent) => event.preventDefault())
  const view = render(app())
  const link = screen.getByRole('link')
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(25)
  view.rerender(app(prevent))
  await vi.advanceTimersByTimeAsync(25)
  expect(preload).toHaveBeenCalledOnce()
  fireEvent.blur(link)
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(prevent).toHaveBeenCalledOnce()
  expect(preload).toHaveBeenCalledOnce()
  view.rerender(app())
  fireEvent.blur(link)
  fireEvent.focus(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(prevent).toHaveBeenCalledOnce()
  expect(preload).toHaveBeenCalledTimes(2)
})

test('equivalent triggers share one subscription and full preloads stay repeatable', () => {
  const { router, beforeLoad } = setup()
  const dispose = vi.fn()
  const setupTrigger = vi.fn(
    ({
      element,
      fire,
      signal,
    }: {
      element: Element
      fire: () => void
      signal: AbortSignal
    }) => {
      element.addEventListener('highlight', fire, { signal })
      return dispose
    },
  )

  const highlighted = createTrigger(setupTrigger)
  const { unmount } = render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          code: highlighted(),
          data: any(highlighted(), highlighted()),
        })}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  expect(setupTrigger).toHaveBeenCalledOnce()
  link.dispatchEvent(new Event('highlight'))
  link.dispatchEvent(new Event('highlight'))
  expect(beforeLoad).toHaveBeenCalledTimes(2)
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
  link.dispatchEvent(new Event('highlight'))
  expect(beforeLoad).toHaveBeenCalledTimes(2)
})

test('equivalent parsed search options preserve a custom trigger deadline', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const after = createTrigger(({ fire }, options: Record<string, unknown>) => {
    const timeout = setTimeout(fire, Number(options.ms))
    return () => clearTimeout(timeout)
  })
  const app = (label: string) => {
    const options = defaultParseSearch('?ms=100')
    return (
      <RouterContextProvider router={router}>
        <Link to="/products/1" preload={preloadPlan({ data: after(options) })}>
          {label}
        </Link>
      </RouterContextProvider>
    )
  }
  const view = render(app('Product'))
  await vi.advanceTimersByTimeAsync(60)
  view.rerender(app('Sale'))
  await vi.advanceTimersByTimeAsync(40)
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test.each(['retained', 'replaced'])(
  'ref attachment with a %s one-shot native focus trigger',
  (policy) => {
    const { router, beforeLoad } = setup()
    const firstFocus = createTrigger(({ element, fire, signal }) => {
      element.addEventListener('focus', fire, { signal, once: true })
    })
    function Row({ selected }: { selected: boolean }) {
      const [settled, setSettled] = React.useState(false)
      React.useLayoutEffect(() => {
        if (selected) {
          setSettled(true)
        }
      }, [selected])
      return (
        <Link
          to="/products/1"
          state={{ payload: { self: selected && !settled } }}
          preload={preloadPlan({
            data: selected && policy === 'replaced' ? hover() : firstFocus(),
          })}
          ref={selected ? (node) => node?.focus() : undefined}
        />
      )
    }
    const app = (selected: boolean) => (
      <RouterContextProvider router={router}>
        <Row selected={selected} />
      </RouterContextProvider>
    )
    const view = render(app(false))
    view.rerender(app(true))
    expect(screen.getByRole('link')).toHaveFocus()
    if (policy === 'replaced') {
      expect(beforeLoad).not.toHaveBeenCalled()
    } else {
      expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          location: expect.objectContaining({
            state: expect.objectContaining({ payload: { self: true } }),
          }),
        }),
      )
    }
  },
)

test('replacement subscriptions can reuse the same element registration', () => {
  const { router, beforeLoad } = setup()
  const registry = new Map<Element, () => void>()
  const custom = createTrigger(({ element, fire }, _option: number) => {
    registry.set(element, fire)
    return () => {
      registry.delete(element)
    }
  })
  const app = (option: number) => (
    <RouterContextProvider router={router}>
      <Link to="/products/1" preload={preloadPlan({ data: custom(option) })} />
    </RouterContextProvider>
  )
  const view = render(app(1))
  view.rerender(app(2))
  registry.get(screen.getByRole('link'))!()
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('a parent layout effect sees the new custom trigger at the same URL', async () => {
  const { router, loader } = setup()
  const highlighted = createTrigger(({ element, signal, fire }) => {
    element.addEventListener('highlight', fire, { signal })
  })
  function Row({ data }: { data: boolean }) {
    const ref = React.useRef<HTMLAnchorElement>(null)
    React.useLayoutEffect(() => {
      if (data) {
        ref.current!.dispatchEvent(new Event('highlight'))
      }
    }, [data])
    return (
      <Link
        ref={ref}
        to="/products/1"
        preload={preloadPlan(
          data ? { data: highlighted() } : { code: highlighted() },
        )}
      />
    )
  }
  const app = (data: boolean) => (
    <RouterContextProvider router={router}>
      <Row data={data} />
    </RouterContextProvider>
  )
  const view = render(app(false))
  await act(async () => view.rerender(app(true)))
  expect(loader).toHaveBeenCalledWith(
    expect.objectContaining({ preload: true }),
  )
})

test.each(['disable', 'retarget'])(
  'a focus handler cannot restore an obsolete subscription after %s',
  (change) => {
    const { router, beforeLoad } = setup()
    const highlighted = createTrigger(({ element, signal, fire }) => {
      element.addEventListener('highlight', fire, { signal })
    })
    const plan = preloadPlan({ data: any(focus(), highlighted()) })
    function Row() {
      const [changed, setChanged] = React.useState(false)
      return (
        <Link
          to={changed && change === 'retarget' ? '/products/2' : '/products/1'}
          preload={changed && change === 'disable' ? false : plan}
          onFocus={() => flushSync(() => setChanged(true))}
        />
      )
    }
    render(
      <RouterContextProvider router={router}>
        <Row />
      </RouterContextProvider>,
    )
    fireEvent.focus(screen.getByRole('link'))
    beforeLoad.mockClear()
    screen.getByRole('link').dispatchEvent(new Event('highlight'))
    if (change === 'disable') {
      expect(beforeLoad).not.toHaveBeenCalled()
    } else {
      expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ params: { id: '2' } }),
      )
    }
  },
)

test.each(['onFocus', 'onFocusCapture'] as const)(
  'suspending during %s cannot restart hidden subscriptions',
  async (handler) => {
    vi.useFakeTimers()
    const { router, beforeLoad } = setup()
    const wait = createControlledPromise<void>()
    const subscribe = vi.fn()
    const cleanup = vi.fn()
    const custom = createTrigger(() => {
      subscribe()
      return cleanup
    })
    const plan = preloadPlan({ data: any(custom(), focus({ delay: 50 })) })
    function Row() {
      const [hidden, hide] = React.useState(false)
      if (hidden) {
        throw wait
      }
      return (
        <Link
          to="/products/1"
          preload={plan}
          {...{ [handler]: () => flushSync(() => hide(true)) }}
        />
      )
    }
    const view = render(
      <RouterContextProvider router={router}>
        <React.Suspense fallback="Loading">
          <Row />
        </React.Suspense>
      </RouterContextProvider>,
    )
    fireEvent.focus(screen.getByRole('link'))
    expect(screen.getByText('Loading')).toBeDefined()
    await vi.advanceTimersByTimeAsync(50)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(subscribe).toHaveBeenCalledOnce()
    view.unmount()
    expect(cleanup).toHaveBeenCalledOnce()
  },
)

test('a callback ref returning an assignment is cleared on unmount', () => {
  const { router } = setup()
  let current: HTMLAnchorElement | null = null
  const assign: (node: HTMLAnchorElement | null) => void = (node) =>
    (current = node)
  const view = render(
    <RouterContextProvider router={router}>
      <Link to="/products/1" ref={assign} />
    </RouterContextProvider>,
  )
  expect(current).toBe(screen.getByRole('link'))
  view.unmount()
  expect(current).toBeNull()
})

test('a React 19 function host keeps a pending wait across ref cleanup and replacement', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const plan = preloadPlan({ data: focus({ delay: 50 }) })
  const dispose = vi.fn()
  const first = vi.fn(() => dispose)
  const second = React.createRef<HTMLAnchorElement>()
  function Anchor(props: React.ComponentPropsWithRef<'a'>) {
    return <a {...props} />
  }
  const app = (ref: React.Ref<HTMLAnchorElement>) => (
    <RouterContextProvider router={router}>
      <Link as={Anchor} to="/products/1" preload={plan} ref={ref} />
    </RouterContextProvider>
  )
  const view = render(app(first))
  const anchor = screen.getByRole('link')
  expect(first).toHaveBeenCalledExactlyOnceWith(anchor)
  fireEvent.focus(anchor)
  await vi.advanceTimersByTimeAsync(25)
  view.rerender(app(second))
  expect(dispose).toHaveBeenCalledOnce()
  expect(second.current).toBe(anchor)
  await vi.advanceTimersByTimeAsync(25)
  expect(beforeLoad).toHaveBeenCalledOnce()
  view.unmount()
  expect(second.current).toBeNull()
})

test.each(['before', 'during'])(
  'focus %s ref attachment uses the latest history state at the same URL',
  (phase) => {
    const { router, beforeLoad } = setup()
    const plan = preloadPlan({ data: focus() })
    const first = React.createRef<HTMLAnchorElement>()
    function Earlier({ anchor }: { anchor: HTMLAnchorElement | null }) {
      React.useLayoutEffect(() => anchor?.focus(), [anchor])
      return null
    }
    const app = (anchor: HTMLAnchorElement | null) => (
      <RouterContextProvider router={router}>
        {phase === 'before' && <Earlier anchor={anchor} />}
        <Link
          to="/products/1"
          state={{ payload: { self: !!anchor } }}
          preload={plan}
          ref={
            anchor
              ? (element) => {
                  if (phase === 'during') {
                    element?.focus()
                  }
                }
              : first
          }
        />
      </RouterContextProvider>
    )
    const view = render(app(null))
    view.rerender(app(first.current))
    expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        location: expect.objectContaining({
          state: expect.objectContaining({ payload: { self: true } }),
        }),
      }),
    )
  },
)

test('a Link resumes its subscriptions when Suspense reveals it again', async () => {
  const { router, beforeLoad } = setup()
  const wait = createControlledPromise<void>()
  const highlighted = createTrigger(({ element, signal, fire }) => {
    element.addEventListener('highlight', fire, { signal })
  })
  const plan = preloadPlan({ data: highlighted() })
  function Sibling({ suspend }: { suspend: boolean }) {
    if (suspend) {
      throw wait
    }
    return null
  }
  const app = (suspend: boolean) => (
    <RouterContextProvider router={router}>
      <React.Suspense fallback="Loading">
        <Link to="/products/1" preload={plan} />
        <Sibling suspend={suspend} />
      </React.Suspense>
    </RouterContextProvider>
  )
  const view = render(app(false))
  view.rerender(app(true))
  expect(screen.getByText('Loading')).toBeDefined()
  await act(async () => {
    view.rerender(app(false))
    wait.resolve()
  })
  screen.getByRole('link').dispatchEvent(new Event('highlight'))
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test.each(['host', 'child'])(
  'a %s ref can focus the same Link when Suspense reveals it',
  async (source) => {
    const { router, beforeLoad } = setup()
    const wait = createControlledPromise<void>()
    const focusRef = (element: HTMLAnchorElement | null) => element?.focus()
    const subscribe = vi.fn()
    const highlighted = createTrigger(({ element, signal, fire }) => {
      subscribe()
      element.addEventListener('highlight', fire, { signal })
    })
    const plan = preloadPlan({ data: any(focus(), highlighted()) })
    function Sibling({ suspend }: { suspend: boolean }) {
      if (suspend) {
        throw wait
      }
      return null
    }
    const app = (suspend: boolean) => (
      <RouterContextProvider router={router}>
        <React.Suspense fallback={<button autoFocus>Loading</button>}>
          <Link
            to="/products/1"
            preload={plan}
            ref={source === 'host' ? focusRef : undefined}
          >
            {source === 'child' && (
              <span ref={(node) => node?.closest('a')?.focus()} />
            )}
          </Link>
          <Sibling suspend={suspend} />
        </React.Suspense>
      </RouterContextProvider>
    )
    const view = render(app(false))
    expect(beforeLoad).toHaveBeenCalledOnce()
    view.rerender(app(true))
    expect(screen.getByRole('button')).toHaveFocus()
    expect(subscribe).toHaveBeenCalledOnce()
    beforeLoad.mockClear()
    await act(async () => {
      view.rerender(app(false))
      wait.resolve()
    })
    expect(screen.getByRole('link')).toHaveFocus()
    expect(beforeLoad).toHaveBeenCalledOnce()
  },
)

test('failed setup releases both the previous and partially installed triggers', () => {
  const { router, beforeLoad } = setup()
  const query = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => query)
  const dispose = vi.fn()
  const partial = createTrigger(() => dispose)
  const invalid = createTrigger(() => {
    throw new Error('setup failed')
  })
  const app = (fail: boolean) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          data: fail ? any(partial(), invalid()) : media('all'),
        })}
      />
    </RouterContextProvider>
  )
  const view = render(app(false))
  expect(() => view.rerender(app(true))).toThrow('setup failed')
  query.matches = true
  query.dispatchEvent(new Event('change'))
  expect(beforeLoad).not.toHaveBeenCalled()
  expect(dispose).toHaveBeenCalledOnce()
})

test('plans without hover leave pointer handlers untouched', () => {
  const { router, beforeLoad } = setup()
  const enter = vi.fn()
  render(
    <RouterContextProvider router={router}>
      <div onPointerOverCapture={(event) => event.preventDefault()}>
        <Link
          to="/products/1"
          preload={preloadPlan({ data: focus() })}
          onPointerEnter={enter}
        />
      </div>
    </RouterContextProvider>,
  )
  fireEvent.pointerOver(screen.getByRole('link'))
  expect(enter).toHaveBeenCalledOnce()
  expect(beforeLoad).not.toHaveBeenCalled()
})

test.each(['initial', 'replacement'])(
  'a custom host can autofocus before its %s ref attaches',
  async (phase) => {
    vi.useFakeTimers()
    const { router, beforeLoad } = setup()
    function ButtonLink(props: React.ComponentPropsWithRef<'button'>) {
      return <button {...props} autoFocus />
    }
    const app = (button: boolean) => (
      <RouterContextProvider router={router}>
        <Link
          as={button ? ButtonLink : 'a'}
          to="/products/1"
          preload={button && preloadPlan({ data: focus({ delay: 50 }) })}
        />
      </RouterContextProvider>
    )
    const view = render(app(phase === 'initial'))
    if (phase === 'replacement') {
      view.rerender(app(true))
    }
    expect(screen.getByRole('button')).toHaveFocus()
    await vi.advanceTimersByTimeAsync(50)
    expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ params: { id: '1' } }),
    )
  },
)

test('an empty plan overrides the router default until preload is omitted', () => {
  const { router, beforeLoad } = setup(preloadPlan({ data: intent() }))
  const app = (plan?: ReturnType<typeof preloadPlan>) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        {...(plan === undefined ? { title: undefined } : { preload: plan })}
      />
    </RouterContextProvider>
  )
  const view = render(app(preloadPlan({ data: focus() })))
  view.rerender(app(preloadPlan({})))
  fireEvent.pointerOver(screen.getByRole('link'))
  view.rerender(app(preloadPlan({ code: false, data: false })))
  fireEvent.focus(screen.getByRole('link'))
  expect(beforeLoad).not.toHaveBeenCalled()
  view.rerender(app())
  fireEvent.pointerOver(screen.getByRole('link'))
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('a ref focusing a retargeted link keeps the new delay and drops the old one', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const app = (id: string) => (
    <RouterContextProvider router={router}>
      <Link
        to={`/products/${id}`}
        preload={preloadPlan({ data: focus({ delay: 50 }) })}
        ref={(element) => {
          element?.focus()
        }}
      />
    </RouterContextProvider>
  )
  const view = render(app('1'))
  await vi.advanceTimersByTimeAsync(25)
  screen.getByRole('link').blur()
  view.rerender(app('2'))
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ params: { id: '2' } }),
  )
})

test('a prepared default shares descriptions but keeps separate destinations and waits', async () => {
  vi.useFakeTimers()
  const delayed = focus({ delay: 50 })
  const shared = preloadPlan({
    code: delayed,
    data: any(delayed, any(delayed, hover())),
  })
  const { router, beforeLoad, loader } = setup(shared)
  const app = (id: string, showFirst: boolean) => (
    <RouterContextProvider router={router}>
      {showFirst && (
        <Link to="/products/1" preload={shared}>
          first
        </Link>
      )}
      <Link to={`/products/${id}`}>second</Link>
    </RouterContextProvider>
  )
  const view = render(app('2', true))
  fireEvent.focus(screen.getByText('first'))
  fireEvent.focus(screen.getByText('second'))
  await vi.advanceTimersByTimeAsync(25)
  view.rerender(app('2', false))
  await vi.advanceTimersByTimeAsync(25)
  expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ params: { id: '2' } }),
  )
  expect(loader).toHaveBeenCalledWith(
    expect.objectContaining({ preload: true }),
  )
  view.rerender(app('3', false))
  fireEvent.pointerOver(screen.getByText('second'))
  expect(beforeLoad).toHaveBeenLastCalledWith(
    expect.objectContaining({ params: { id: '3' } }),
  )
})

test('an equivalent inline plan skips rendering the custom host', () => {
  const { router } = setup()
  const renders = vi.fn()
  const StoreLink = React.forwardRef<
    HTMLAnchorElement,
    React.ComponentPropsWithoutRef<'a'>
  >((props, ref) => {
    renders()
    return <a {...props} ref={ref} />
  })
  const app = () => (
    <RouterContextProvider router={router}>
      <Link
        as={StoreLink}
        to="/products/1"
        preload={preloadPlan({ data: any(hover({ delay: 50 }), focus()) })}
      />
    </RouterContextProvider>
  )
  const { rerender } = render(app())
  rerender(app())
  expect(renders).toHaveBeenCalledOnce()
})

test('preventing blur cannot keep an expired focus wait alive', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        onBlur={(event) => event.preventDefault()}
        preload={preloadPlan({ data: focus({ delay: 50 }) })}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  fireEvent.focus(link)
  fireEvent.blur(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).not.toHaveBeenCalled()
})

test('visibility arms and disposes nested waits, including on re-entry', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const notify: Array<(visible: boolean) => void> = []
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        callback: (entries: Array<{ isIntersecting: boolean }>) => void,
      ) {
        notify.push((isIntersecting) => callback([{ isIntersecting }]))
      }
      observe() {}
      disconnect = disconnect
    },
  )
  const view = render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          data: any(
            visible({ delay: 100 }),
            whileVisible(any(mount(), touchStart(), focus({ delay: 50 }))),
          ),
        })}
      />
    </RouterContextProvider>,
  )
  const anchor = screen.getByRole('link')
  fireEvent.touchStart(anchor)
  expect(beforeLoad).not.toHaveBeenCalled()
  notify.forEach((change) => change(true))
  fireEvent.touchStart(anchor)
  fireEvent.focus(anchor)
  notify.forEach((change) => change(false))
  await vi.advanceTimersByTimeAsync(100)
  expect(beforeLoad).toHaveBeenCalledTimes(2)
  notify.forEach((change) => change(true))
  await vi.advanceTimersByTimeAsync(100)
  expect(beforeLoad).toHaveBeenCalledTimes(4)
  view.unmount()
  expect(disconnect).toHaveBeenCalledTimes(notify.length)
  notify.forEach((change) => change(true))
  await vi.advanceTimersByTimeAsync(100)
  expect(beforeLoad).toHaveBeenCalledTimes(4)
})

test('cyclic trigger options stay opaque across plan changes', () => {
  const { router } = setup()
  const dispose = vi.fn()
  const subscribe = vi.fn((_options: { owner: object }) => dispose)
  const custom = createTrigger((_context, options: { owner: object }) =>
    subscribe(options),
  )
  function makePlan() {
    const owner: { self?: object } = {}
    owner.self = owner
    return { data: custom({ owner }) }
  }
  const app = (plan: ReturnType<typeof makePlan>) => (
    <RouterContextProvider router={router}>
      <Link to="/products/1" preload={preloadPlan(plan)} />
    </RouterContextProvider>
  )
  const first = makePlan()
  const { rerender } = render(app(first))
  rerender(app(first))
  expect(dispose).not.toHaveBeenCalled()
  rerender(app(makePlan()))
  expect(dispose).toHaveBeenCalledOnce()
  expect(subscribe).toHaveBeenCalledTimes(2)
})

test('blocked navigation cancels built-in waits but keeps custom subscriptions', async () => {
  vi.useFakeTimers()
  const request = vi.fn(() => 1)
  const cancel = vi.fn()
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', cancel)
  const { router, beforeLoad } = setup()
  const blockerFn = vi.fn(() => true)
  const unblock = router.history.block({ blockerFn })
  const dispose = vi.fn()
  const highlight = createTrigger(({ element, signal, fire }) => {
    element.addEventListener('highlight', fire, { signal })
    return dispose
  })
  const { unmount } = render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({
          data: any(idle(), hover({ delay: 50 }), highlight()),
        })}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  fireEvent.pointerOver(link)
  fireEvent.click(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(blockerFn).toHaveBeenCalledOnce()
  expect(cancel).toHaveBeenCalledWith(1)
  expect(request).toHaveBeenCalledOnce()
  expect(beforeLoad).not.toHaveBeenCalled()
  expect(dispose).not.toHaveBeenCalled()
  link.dispatchEvent(new Event('highlight'))
  fireEvent.pointerOut(link)
  fireEvent.pointerOver(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).toHaveBeenCalledTimes(2)
  unblock()
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
})

test('an import finishing after retargeting cannot retire the new code trigger', async () => {
  const root = createRootRoute()
  const pending = createControlledPromise<void>()
  const first = vi.fn(async () => {
    await pending
    return { default: () => null }
  })
  const second = vi.fn(async () => ({ default: () => null }))
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: 'a',
        component: lazyRouteComponent(first),
      }),
      createRoute({
        getParentRoute: () => root,
        path: 'b',
        component: lazyRouteComponent(second),
      }),
    ]),
    history: createMemoryHistory(),
  })
  const plan = preloadPlan({ code: hover() })
  const app = (to: '/a' | '/b') => (
    <RouterContextProvider router={router}>
      <Link to={to} preload={plan} />
    </RouterContextProvider>
  )
  const view = render(app('/a'))
  const link = screen.getByRole('link')
  fireEvent.pointerOver(link)
  await vi.waitFor(() => expect(first).toHaveBeenCalledOnce())
  fireEvent.pointerOut(link)
  view.rerender(app('/b'))
  await act(async () => pending.resolve())
  expect(second).not.toHaveBeenCalled()
  fireEvent.pointerOver(link)
  await vi.waitFor(() => expect(second).toHaveBeenCalledOnce())
})

test('code bindings retry an unconfirmed import, then retire without stopping data', async () => {
  const root = createRootRoute()
  const beforeLoad = vi.fn()
  const importer = vi
    .fn(async () => ({ default: () => null }))
    .mockRejectedValueOnce(new Error('offline'))
  const route = createRoute({
    getParentRoute: () => root,
    path: 'page',
    beforeLoad,
    component: lazyRouteComponent(importer),
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory(),
  })
  const dispose = vi.fn()
  let warm!: () => void
  const request = createTrigger(({ fire }) => {
    warm = fire
    return dispose
  })
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/page"
        preload={preloadPlan({ code: request(), data: focus() })}
      />
    </RouterContextProvider>,
  )
  await act(async () => warm())
  expect(dispose).not.toHaveBeenCalled()
  await act(async () => warm())
  expect(importer).toHaveBeenCalledTimes(2)
  expect(dispose).toHaveBeenCalledOnce()
  fireEvent.focus(screen.getByRole('link'))
  expect(beforeLoad).toHaveBeenCalledOnce()
})
