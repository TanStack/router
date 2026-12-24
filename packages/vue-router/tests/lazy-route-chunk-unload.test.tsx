import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import { afterEach, expect, test, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/router-core'
import * as Vue from 'vue'
import { lazyRouteComponent } from '../src'

// https://github.com/TanStack/router/issues/8827
const message =
  'error loading dynamically imported module: http://localhost/assets/page.js'
const reloadKey = `tanstack_router_reload:${message}`

afterEach(() => {
  cleanup()
  // Clears the shared state left by a test that ends while the page is leaving.
  window.dispatchEvent(new Event('pageshow'))
  sessionStorage.clear()
  vi.restoreAllMocks()
})

test('does not reload when the import is cancelled because the page is unloading', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce({ default: () => <div>Loaded</div> })
  const Page = lazyRouteComponent(importer)

  const preload = Page.preload!()
  window.dispatchEvent(new Event('beforeunload'))
  first.reject(new TypeError(message))
  await preload

  render(Page)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()

  // The page stayed after all, so the import is retried.
  await fireEvent.pointerDown(document.body)
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()
})

test('still reloads once for a missing module when the page is not unloading', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Page = lazyRouteComponent(() => Promise.reject(new TypeError(message)))

  await Page.preload!()
  render(Page)

  expect(sessionStorage.getItem(reloadKey)).toBe('1')
})

test('retries when the page stays before the route renders', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce({ default: () => <div>Loaded</div> })
  const Page = lazyRouteComponent(importer)

  const preload = Page.preload!()
  window.dispatchEvent(new Event('beforeunload'))
  first.reject(new TypeError(message))
  await preload

  // Restored from the back/forward cache before the route is rendered.
  window.dispatchEvent(new Event('pageshow'))
  await Promise.resolve()

  render(Page)
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()
})

test('reloads once if the retried import is still missing after the page stays', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockRejectedValueOnce(new TypeError(message))
  const Page = lazyRouteComponent(importer)

  const preload = Page.preload!()
  window.dispatchEvent(new Event('beforeunload'))
  first.reject(new TypeError(message))
  await preload

  render(Page)
  await fireEvent.keyDown(document.body)
  await vi.waitFor(() => expect(sessionStorage.getItem(reloadKey)).toBe('1'))
  expect(importer).toHaveBeenCalledTimes(2)
})

test('does not reload for an import that starts after the page began unloading', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const pending = createControlledPromise<never>()
  const late = createControlledPromise<never>()
  const Other = lazyRouteComponent(() => pending)
  const importer = vi
    .fn()
    .mockReturnValueOnce(late)
    .mockResolvedValueOnce({ default: () => <div>Loaded</div> })
  const Page = lazyRouteComponent(importer)

  // Another route is still loading when the user leaves.
  void Other.preload!()
  window.dispatchEvent(new Event('beforeunload'))

  // This import starts after beforeunload and is cancelled by the unload.
  const preload = Page.preload!()
  late.reject(new TypeError(message))
  await preload

  render(Page)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()

  await fireEvent.pointerDown(document.body)
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()
})

test('retries an import that the unload cancels after the route mounted', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce({ default: () => <div>Loaded</div> })
  const Page = lazyRouteComponent(importer)

  // Mounting starts the import.
  render(Page)
  await vi.waitFor(() => expect(importer).toHaveBeenCalledTimes(1))
  window.dispatchEvent(new Event('beforeunload'))
  first.reject(new TypeError(message))
  // Let the failed import settle before the page shows it stayed.
  await new Promise((resolve) => setTimeout(resolve))

  await fireEvent.pointerDown(document.body)
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()
})

test('retries without another event when the page stayed before the import failed', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce({ default: () => <div>Loaded</div> })
  const Page = lazyRouteComponent(importer)

  const preload = Page.preload!()
  window.dispatchEvent(new Event('beforeunload'))
  // The page stays (a mailto: link, say) before the cancelled import rejects.
  window.dispatchEvent(new Event('pointerdown'))
  first.reject(new TypeError(message))
  await preload

  render(Page)
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(reloadKey)).toBeNull()
})

test('shows the error when the retried import fails for another reason', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const first = createControlledPromise<never>()
  const importer = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockRejectedValueOnce(new Error('Broken module'))
  const Page = lazyRouteComponent(importer)

  const preload = Page.preload!()
  window.dispatchEvent(new Event('beforeunload'))
  first.reject(new TypeError(message))
  await preload

  // Stands in for the route's error boundary.
  const Boundary = Vue.defineComponent({
    setup() {
      const error = Vue.ref<unknown>()
      Vue.onErrorCaptured((err) => {
        error.value = err
        return false
      })
      return () =>
        error.value
          ? Vue.h('div', null, (error.value as Error).message)
          : Vue.h(Page)
    },
  })

  render(Boundary)
  await fireEvent.pointerDown(document.body)
  expect(await screen.findByText('Broken module')).toBeInTheDocument()
  expect(importer).toHaveBeenCalledTimes(2)
})
