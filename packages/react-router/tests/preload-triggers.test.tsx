import * as React from 'react'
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
import { any, createTrigger, focus, hover, idle, intent } from '../src/triggers'
import type { PreloadPlan } from '../src'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(defaultPreload?: PreloadPlan | 'intent') {
  const root = createRootRoute()
  const loader = vi.fn(({ params }: { params: { id: string } }) => params.id)
  const importer = vi.fn(async () => ({ loader }))
  const componentPreload = vi.fn(async () => {})
  const product = createRoute({
    getParentRoute: () => root,
    path: '/products/$id',
    loader: lazyFn(importer, 'loader'),
    component: Object.assign(() => null, { preload: componentPreload }),
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: root.addChildren([product]),
    defaultPreload,
  })
  const preload = vi.spyOn(router, 'preloadRoute')
  return { router, loader, importer, preload, componentPreload }
}

test('one idle wakeup warms a shared route once without merging data across params', async () => {
  const request = vi.fn<(callback: IdleRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const { router, importer, loader, componentPreload } = setup({
    code: idle(),
    data: hover(),
  })
  const match = vi.spyOn(router, 'getMatchedRoutes')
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
  match.mockClear()
  await act(async () => {
    request.mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 50 })
  })
  expect(match).toHaveBeenCalledTimes(100)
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

test('the same trigger can switch from code warming to a full preload', async () => {
  const { router, loader, importer, preload } = setup()
  const app = (data: boolean) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={data ? any(focus(), focus()) : { code: focus() }}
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
  expect(preload).toHaveBeenCalledOnce()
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
      <Link to="/p/1" preload={any(any(highlighted(), hover()), focus())} />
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
  const preload = vi.spyOn(router, 'preloadRoute')
  render(
    <RouterContextProvider router={router}>
      <Link to="/product" preload={any(idle(), hover())} />
    </RouterContextProvider>,
  )
  request.mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 50 })
  await preload.mock.results[0]!.value
  fireEvent.pointerOver(screen.getByRole('link'))
  await preload.mock.results[1]!.value
  expect(loader).toHaveBeenCalledTimes(2)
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
      <Link to="/products/1" preload={idle({ timeout: 123 })}>
        Idle
      </Link>
      <Link to="/products/2" preload={intent()}>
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

test('inline triggers keep their own timers across real rerenders', async () => {
  vi.useFakeTimers()
  const { router, preload, importer } = setup()
  const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
    const timer = setTimeout(fire, ms)
    return () => clearTimeout(timer)
  })
  const app = (label: string, delay: number) => (
    <RouterContextProvider router={router}>
      <Link
        to="/products/1"
        preload={{
          code: after({ ms: 500 }),
          data: any(hover({ delay }), focus()),
        }}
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
  expect(preload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(20)
  expect(preload).toHaveBeenCalledOnce()
  rerender(app('third', 120))
  await vi.advanceTimersByTimeAsync(420)
  // A full preload and the original timer both imported the loader.
  expect(importer).toHaveBeenCalledTimes(2)
})

test('createLink inherits only selected targets, composes events and cancels stale work', async () => {
  vi.useFakeTimers()
  const { router, preload } = setup('intent')
  const StoreLink = createLink(
    React.forwardRef<HTMLAnchorElement, React.ComponentPropsWithoutRef<'a'>>(
      (props, ref) => <a {...props} ref={ref} />,
    ),
  )
  const app = (id: string) => (
    <RouterContextProvider router={router}>
      <StoreLink
        to={`/products/${id}`}
        preload={{ data: 'default', code: hover() }}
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
  expect(preload).not.toHaveBeenCalled()
  fireEvent.mouseOver(link)
  rerender(app('2'))
  await vi.advanceTimersByTimeAsync(50)
  expect(preload).not.toHaveBeenCalled()
  fireEvent.mouseOver(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(preload).toHaveBeenCalledWith(
    expect.objectContaining({ to: '/products/2' }),
  )
})

test('equivalent triggers share one subscription and full preloads stay repeatable', () => {
  const { router, preload } = setup()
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
        preload={{
          code: highlighted(),
          data: any(highlighted(), highlighted()),
        }}
      />
    </RouterContextProvider>,
  )
  const link = screen.getByRole('link')
  expect(setupTrigger).toHaveBeenCalledOnce()
  link.dispatchEvent(new Event('highlight'))
  link.dispatchEvent(new Event('highlight'))
  expect(preload).toHaveBeenCalledTimes(2)
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
  link.dispatchEvent(new Event('highlight'))
  expect(preload).toHaveBeenCalledTimes(2)
})

test('an equivalent inline plan skips rendering the custom host', () => {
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
  const app = (delay: number) => (
    <RouterContextProvider router={router}>
      <StoreLink
        to="/products/1"
        preload={{ data: any(hover({ delay }), focus()) }}
      />
    </RouterContextProvider>
  )
  const { rerender } = render(app(50))
  rerender(app(50))
  expect(renders).toHaveBeenCalledOnce()
  rerender(app(80))
  expect(renders).toHaveBeenCalledTimes(2)
})

test('blocked navigation cancels built-in waits but keeps custom subscriptions', async () => {
  vi.useFakeTimers()
  const request = vi.fn(() => 1)
  const cancel = vi.fn()
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', cancel)
  const { router, preload } = setup()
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
        preload={any(idle(), hover({ delay: 50 }), highlight())}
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
  expect(preload).not.toHaveBeenCalled()
  expect(dispose).not.toHaveBeenCalled()
  link.dispatchEvent(new Event('highlight'))
  fireEvent.pointerOut(link)
  fireEvent.pointerOver(link)
  await vi.advanceTimersByTimeAsync(50)
  expect(preload).toHaveBeenCalledTimes(2)
  unblock()
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
})

test('code bindings retry an unconfirmed import, then retire without stopping data', async () => {
  const root = createRootRoute()
  const importer = vi
    .fn(async () => ({ default: () => null }))
    .mockRejectedValueOnce(new Error('offline'))
  const route = createRoute({
    getParentRoute: () => root,
    path: 'page',
    component: lazyRouteComponent(importer),
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory(),
  })
  const preload = vi.spyOn(router, 'preloadRoute')
  const dispose = vi.fn()
  let warm!: () => void
  const request = createTrigger(({ fire }) => {
    warm = fire
    return dispose
  })
  render(
    <RouterContextProvider router={router}>
      <Link to="/page" preload={{ code: request(), data: focus() }} />
    </RouterContextProvider>,
  )
  await act(async () => warm())
  expect(dispose).not.toHaveBeenCalled()
  await act(async () => warm())
  expect(importer).toHaveBeenCalledTimes(2)
  expect(dispose).toHaveBeenCalledOnce()
  fireEvent.focus(screen.getByRole('link'))
  expect(preload).toHaveBeenCalledOnce()
})
