import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { act, cleanup, render } from '@testing-library/react'
import { createControlledPromise } from '@tanstack/react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { Hydrate } from '../Hydrate'
import { prepare, visible } from '../hydration'
import type { HydrationPrefetchContext } from '../Hydrate'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function observeVisibility(entries = [{ isIntersecting: true }]) {
  const observers = new Map<string, () => void>()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        private notify: (entries: Array<{ isIntersecting: boolean }>) => void,
        private options: IntersectionObserverInit,
      ) {}
      intersect = () => this.notify(entries)
      observe() {
        observers.set(this.options.rootMargin!, this.intersect)
      }

      disconnect() {
        const margin = this.options.rootMargin!
        if (observers.get(margin) === this.intersect) {
          observers.delete(margin)
        }
      }
    },
  )
  return observers
}

async function mount(ui: React.ReactElement) {
  const clientWindow = window
  vi.stubGlobal('window', undefined)
  const html = renderToString(ui)
  vi.stubGlobal('window', clientWindow)
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  const { rerender } = await act(async () =>
    render(ui, { container, hydrate: true }),
  )
  return (next: React.ReactElement) => act(async () => rerender(next))
}

it('does not hold a fresh client mount after intersection', async () => {
  const observers = observeVisibility()
  const data = createControlledPromise<void>()
  const prefetch = vi.fn(() => data)
  const click = vi.fn()
  const { getByRole, queryByRole } = await act(async () =>
    render(
      <Hydrate when={visible()} split={false} prefetch={prepare(prefetch)}>
        <button onClick={click}>reviews</button>
      </Hydrate>,
    ),
  )
  expect(queryByRole('button')).toBeNull()
  await act(() => observers.get('600px')!())
  getByRole('button').click()
  expect(click).toHaveBeenCalledTimes(1)
  expect(prefetch).toHaveBeenCalled()
  await act(() => data.resolve())
})

it.each(['awaited', 'detached'])(
  'hydrates the original button after visibility with %s data and split=false',
  async (mode) => {
    const data = createControlledPromise<void>()
    const ready = vi.fn()
    const click = vi.fn()
    const preloaded = vi.fn()
    const prefetch = vi.fn(({ preload, element }: HydrationPrefetchContext) => {
      const work = Promise.all([preload().then(() => preloaded(element)), data])
      return mode === 'awaited' ? work.then(() => {}) : undefined
    })
    const ui = (
      <Hydrate
        when={visible({ rootMargin: '0px' })}
        prefetch={prepare(prefetch)}
        split={false}
        onHydrated={ready}
      >
        <button onClick={click}>reviews</button>
      </Hydrate>
    )
    vi.stubGlobal('window', undefined)
    const html = renderToString(ui)
    vi.unstubAllGlobals()
    expect(prefetch).not.toHaveBeenCalled()
    const observers = observeVisibility()
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = html
    const button = container.querySelector('button')!
    await act(async () => {
      render(ui, { container, hydrate: true })
    })
    expect(preloaded).toHaveBeenCalledWith(button.parentElement)
    expect(ready).not.toHaveBeenCalled()
    await act(async () => observers.get('0px')!())
    expect(ready).toHaveBeenCalledTimes(mode === 'awaited' ? 0 : 1)
    await act(async () => data.resolve())
    expect(ready).toHaveBeenCalledTimes(1)
    expect(prefetch).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button')).toBe(button)
    button.click()
    expect(click).toHaveBeenCalledTimes(1)
  },
)

it('keeps a typed input while visible preparation reports progress', async () => {
  const work = createControlledPromise<void>()
  function Reviews() {
    const [status, setStatus] = React.useState('idle')
    return (
      <>
        <span>{status}</span>
        <Hydrate
          when={visible()}
          prefetch={prepare(() => {
            setStatus('loading')
            return work
          })}
        >
          <input defaultValue="server" />
        </Hydrate>
      </>
    )
  }
  vi.stubGlobal('window', undefined)
  const html = renderToString(<Reviews />)
  vi.unstubAllGlobals()
  const observers = observeVisibility()
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  const input = container.querySelector('input')!
  input.value = 'typed'
  await act(async () => render(<Reviews />, { container, hydrate: true }))
  expect(container.querySelector('input')).toBe(input)
  await act(() => observers.get('600px')!())
  await act(() => {
    work.resolve()
    return work
  })
  expect(container.querySelector('input')).toBe(input)
  expect(input.value).toBe('typed')
})

it('settles waitFor on a batched intersection without activating the child', async () => {
  const observers = observeVisibility([
    { isIntersecting: false },
    { isIntersecting: true },
  ])
  const reason = vi.fn()
  const ready = vi.fn()
  const app = () => (
    <Hydrate
      when={visible({ rootMargin: '0px' })}
      prefetch={prepare(async ({ waitFor }) => {
        reason(await waitFor(visible({ rootMargin: '200px' })))
      })}
      onHydrated={ready}
    >
      reviews
    </Hydrate>
  )
  const rerender = await mount(app())
  await rerender(app())
  await act(async () => observers.get('200px')!())
  expect(reason.mock.calls).toEqual([['prefetch']])
  expect(ready).not.toHaveBeenCalled()
  await act(async () => observers.get('0px')!())
  expect(ready).toHaveBeenCalledTimes(1)
  expect(observers.size).toBe(0)
})

it('ignores a queued intersection after adding a required prefetch', async () => {
  const observers = observeVisibility()
  const ready = vi.fn()
  const when = visible({ rootMargin: '0px' })
  const data = createControlledPromise<void>()
  function Reviews({ queued }: { queued?: () => void }) {
    React.useLayoutEffect(() => {
      queued?.()
    }, [queued])
    return (
      <Hydrate
        when={when}
        prefetch={queued && prepare(() => data)}
        onHydrated={ready}
      >
        reviews
      </Hydrate>
    )
  }
  const rerender = await mount(<Reviews />)
  await rerender(<Reviews queued={observers.get('0px')} />)
  expect(ready).not.toHaveBeenCalled()
  await act(async () => observers.get('0px')!())
  expect(ready).not.toHaveBeenCalled()
  await act(async () => data.resolve())
  expect(ready).toHaveBeenCalledTimes(1)
})

it.each(['resolve', 'reject'] as const)(
  'ignores abandoned work that completes with %s after reconnect',
  async (outcome) => {
    const observers = observeVisibility()
    const ready = vi.fn()
    const abandoned = createControlledPromise<void>()
    const active = createControlledPromise<void>()
    const reason = vi.fn()
    const prefetch = vi.fn(
      async ({ signal, waitFor }: HydrationPrefetchContext) => {
        const data = prefetch.mock.calls.length === 1 ? abandoned : active
        reason(await waitFor(visible({ rootMargin: '200px' })), signal.aborted)
        await data
      },
    )
    const app = (mode: 'visible' | 'hidden') => (
      <React.Activity mode={mode}>
        <Hydrate
          when={visible({ rootMargin: '0px' })}
          prefetch={prepare(prefetch)}
          onHydrated={ready}
        >
          reviews
        </Hydrate>
      </React.Activity>
    )
    const rerender = await mount(app('visible'))
    await rerender(app('hidden'))
    expect(reason).toHaveBeenCalledWith('abort', true)
    expect(observers.size).toBe(0)
    await rerender(app('visible'))
    await act(async () => observers.get('0px')!())
    expect(reason).toHaveBeenCalledWith('hydrate', false)
    expect(observers.size).toBe(0)
    await act(async () => {
      if (outcome === 'resolve') {
        abandoned.resolve()
      } else {
        abandoned.reject(new Error('stale'))
      }
    })
    expect(ready).not.toHaveBeenCalled()
    await act(async () => active.resolve())
    expect(ready).toHaveBeenCalledTimes(1)
  },
)

it.each(['reconnect', 'remove'])(
  'keeps an intersection while pending preparation changes (%s)',
  async (change) => {
    const observers = observeVisibility()
    const ready = vi.fn()
    const data = createControlledPromise<void>()
    const app = (mode: 'visible' | 'hidden', pending = true) => (
      <React.Activity mode={mode}>
        <Hydrate
          when={visible({ rootMargin: '0px' })}
          prefetch={pending ? prepare(() => data) : undefined}
          onHydrated={ready}
        >
          reviews
        </Hydrate>
      </React.Activity>
    )
    const rerender = await mount(app('visible'))
    await act(async () => observers.get('0px')!())
    expect(ready).not.toHaveBeenCalled()
    if (change === 'reconnect') {
      await rerender(app('hidden'))
      await rerender(app('visible'))
      expect(ready).not.toHaveBeenCalled()
      await act(async () => data.resolve())
    } else {
      await rerender(app('visible', false))
    }
    expect(ready).toHaveBeenCalledTimes(1)
  },
)

it('surfaces a prefetch failure during render', async () => {
  observeVisibility()
  const error = new Error('reviews failed')
  await expect(
    mount(
      <Hydrate
        when={visible()}
        prefetch={prepare(async () => {
          throw error
        })}
      >
        reviews
      </Hydrate>,
    ),
  ).rejects.toBe(error)
})
