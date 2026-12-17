import * as React from 'react'
import { flushSync } from 'react-dom'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Link,
  RouterContextProvider,
  createControlledPromise,
  createLink,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyFn,
  lazyRouteComponent,
} from '../src'
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
  intent,
  media,
  preloadPlan,
} from '../src/triggers'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(defaultPreload?: ReturnType<typeof preloadPlan> | 'intent') {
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
    defaultPreload,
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
  const { router, importer, loader, componentPreload } = setup(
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
  const links = screen.getAllByRole('link')
  fireEvent.pointerOver(links[0]!)
  fireEvent.pointerOver(links[1]!)
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
  expect(loader.mock.calls.map(([ctx]) => ctx.params.id)).toEqual(['0', '1'])
  expect(importer).toHaveBeenCalledOnce()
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
      expect.objectContaining({ preloadTrigger: focus }),
    ),
  )
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('the triggering custom factory stays with the loader when focus and navigation join', async () => {
  const pending = createControlledPromise<void>()
  const loader = vi.fn(() => pending)
  const root = createRootRoute()
  const route = createRoute({
    getParentRoute: () => root,
    path: '/p/$id',
    loader,
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: root.addChildren([route]),
  })
  const highlighted = createTrigger(({ element, fire, signal }) => {
    element.addEventListener('highlight', fire, { signal })
  })
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/p/1"
        preload={preloadPlan({
          data: any(any(highlighted(), hover()), focus()),
        })}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  link.dispatchEvent(new Event('highlight'))
  await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())
  fireEvent.focus(link)
  await act(async () => {
    const navigation = router.navigate({ to: '/p/$id', params: { id: '1' } })
    pending.resolve()
    await navigation
  })
  expect(loader).toHaveBeenCalledOnce()
  expect(loader).toHaveBeenCalledWith(
    expect.objectContaining({
      preload: true,
      cause: 'preload',
      preloadTrigger: highlighted,
    }),
  )
  await router.preloadRoute({ to: '/p/$id', params: { id: '2' } })
  expect(loader).toHaveBeenLastCalledWith(
    expect.objectContaining({ preload: true, preloadTrigger: undefined }),
  )
  await act(async () => router.navigate({ to: '/p/$id', params: { id: '3' } }))
  expect(loader).toHaveBeenLastCalledWith(
    expect.objectContaining({ preload: false, preloadTrigger: undefined }),
  )
})

test('a cached route can decide whether to reload for the firing factory', async () => {
  const request = vi.fn<(callback: IdleRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const root = createRootRoute()
  const loader = vi.fn(() => 'product')
  const route = createRoute({
    getParentRoute: () => root,
    path: '/product',
    shouldReload: ({ preloadTrigger }) => preloadTrigger === hover,
    loader,
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: root.addChildren([route]),
  })
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/product"
        preload={preloadPlan({ data: any(idle(), hover()) })}
      />
    </RouterContextProvider>,
  )
  await act(async () => {
    request.mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 50 })
  })
  expect(loader).toHaveBeenCalledOnce()
  fireEvent.pointerOver(screen.getByRole('link'))
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
  expect(loader).toHaveBeenLastCalledWith(
    expect.objectContaining({ preloadTrigger: hover }),
  )
})

test('idle and intent identify their factory rather than the descriptor or DOM event', async () => {
  const request = vi.fn<(callback: IdleRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const { router, loader } = setup()
  render(
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={preloadPlan({ data: idle({ timeout: 123 }) })}
      >
        Idle
      </Link>
      <Link to="/products/2" preload={preloadPlan({ data: intent() })}>
        Intent
      </Link>
    </RouterContextProvider>,
  )
  await act(async () =>
    request.mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 50 }),
  )
  expect(loader).toHaveBeenCalledWith(
    expect.objectContaining({ preloadTrigger: idle }),
  )
  fireEvent.focus(screen.getByText('Intent'))
  await vi.waitFor(() =>
    expect(loader).toHaveBeenLastCalledWith(
      expect.objectContaining({ preloadTrigger: intent }),
    ),
  )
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
    expect.objectContaining({ preloadTrigger: focus }),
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
        preloadDelay={1000}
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

test('createLink composes events and cancels stale work', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup('intent')
  const StoreLink = createLink(
    React.forwardRef<HTMLAnchorElement, React.ComponentPropsWithoutRef<'a'>>(
      (props, ref) => <a {...props} ref={ref} />,
    ),
  )
  const app = (id: string) => (
    <RouterContextProvider router={router}>
      <StoreLink
        to={`/products/${id}`}
        preload={preloadPlan({ data: intent({ delay: 50 }) })}
        onFocus={(event) => event.preventDefault()}
      >
        {id}
      </StoreLink>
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
    expect.objectContaining({ preloadTrigger: highlighted }),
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

test('changing an inline consumer ref keeps a pending wait on the same anchor', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const plan = preloadPlan({ data: focus({ delay: 50 }) })
  const app = () => (
    <RouterContextProvider router={router}>
      <Link to="/products/1" preload={plan} ref={() => {}} />
    </RouterContextProvider>
  )
  const view = render(app())
  fireEvent.focus(screen.getByRole('link'))
  await vi.advanceTimersByTimeAsync(25)
  view.rerender(app())
  await vi.advanceTimersByTimeAsync(25)
  expect(beforeLoad).toHaveBeenCalledOnce()
})

test('ref focus uses the latest history state with an unchanged plan and URL', () => {
  const { router, beforeLoad } = setup()
  const plan = preloadPlan({ data: focus() })
  const app = (selected: boolean) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        state={{ payload: { self: selected } }}
        preload={plan}
        ref={selected ? (element) => element?.focus() : undefined}
      />
    </RouterContextProvider>
  )
  const view = render(app(false))
  view.rerender(app(true))
  expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      location: expect.objectContaining({
        state: expect.objectContaining({ payload: { self: true } }),
      }),
    }),
  )
})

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

test('a ref can focus the same Link when Suspense reveals it', async () => {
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
        <Link to="/products/1" preload={plan} ref={focusRef} />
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
})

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

test('a custom host can autofocus before its ref attaches', async () => {
  vi.useFakeTimers()
  const { router, beforeLoad } = setup()
  const ButtonLink = createLink(
    React.forwardRef<
      HTMLButtonElement,
      React.ComponentPropsWithoutRef<'button'>
    >((props, ref) => <button {...props} ref={ref} autoFocus />),
  )
  render(
    <RouterContextProvider router={router}>
      <ButtonLink
        to="/products/1"
        preload={preloadPlan({ data: focus({ delay: 50 }) })}
      />
    </RouterContextProvider>,
  )
  expect(screen.getByRole('button')).toHaveFocus()
  await vi.advanceTimersByTimeAsync(50)
  expect(beforeLoad).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ params: { id: '1' } }),
  )
})

test('an empty plan overrides the router default until preload is omitted', () => {
  const { router, beforeLoad } = setup('intent')
  const app = (plan?: ReturnType<typeof preloadPlan>) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preloadDelay={0}
        {...(plan === undefined ? { title: undefined } : { preload: plan })}
      />
    </RouterContextProvider>
  )
  const view = render(app(preloadPlan({ data: focus() })))
  view.rerender(app(preloadPlan({})))
  fireEvent.mouseOver(screen.getByRole('link'))
  view.rerender(app(preloadPlan({ code: false, data: false })))
  fireEvent.focus(screen.getByRole('link'))
  expect(beforeLoad).not.toHaveBeenCalled()
  view.rerender(app())
  fireEvent.mouseOver(screen.getByRole('link'))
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
    expect.objectContaining({ preloadTrigger: focus }),
  )
  view.rerender(app('3', false))
  fireEvent.pointerOver(screen.getByText('second'))
  expect(beforeLoad).toHaveBeenLastCalledWith(
    expect.objectContaining({ params: { id: '3' } }),
  )
})

test('a stable prepared plan skips rendering the custom host', () => {
  const { router } = setup()
  const renders = vi.fn()
  const StoreLink = createLink(
    React.forwardRef<HTMLAnchorElement, React.ComponentPropsWithoutRef<'a'>>(
      (props, ref) => {
        renders()
        return <a {...props} ref={ref} />
      },
    ),
  )
  const plan = preloadPlan({ data: any(hover({ delay: 50 }), focus()) })
  const app = () => (
    <RouterContextProvider router={router}>
      <StoreLink to="/products/1" preload={plan} />
    </RouterContextProvider>
  )
  const { rerender } = render(app())
  rerender(app())
  expect(renders).toHaveBeenCalledOnce()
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
