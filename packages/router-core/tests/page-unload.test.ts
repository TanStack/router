import { afterEach, expect, test, vi } from 'vitest'
import { waitForPageToStay, watchPageUnload } from '../src/utils'

// https://github.com/TanStack/router/issues/8827
afterEach(() => {
  // Any leftover "leaving" state ends when the page is shown again.
  window.dispatchEvent(new Event('pageshow'))
  vi.restoreAllMocks()
})

test('reports an unload that happens while the import is pending', () => {
  const stop = watchPageUnload()
  window.dispatchEvent(new Event('beforeunload'))
  expect(stop()).toBe(true)
})

test('reports nothing when the page does not unload', () => {
  const stop = watchPageUnload()
  expect(stop()).toBe(false)
})

test('reports an import that starts after beforeunload', () => {
  const first = watchPageUnload()
  window.dispatchEvent(new Event('beforeunload'))

  // Started while the page was already leaving.
  const second = watchPageUnload()
  first()
  expect(second()).toBe(true)
})

test('an import that starts after the page stayed is not affected', () => {
  const first = watchPageUnload()
  window.dispatchEvent(new Event('beforeunload'))
  first()

  window.dispatchEvent(new Event('pointerdown'))
  const second = watchPageUnload()
  expect(second()).toBe(false)
})

test('only listens for beforeunload while an import is pending', () => {
  const add = vi.spyOn(window, 'addEventListener')
  const remove = vi.spyOn(window, 'removeEventListener')
  const beforeUnloadCalls = (spy: typeof add) =>
    spy.mock.calls.filter(([event]) => event === 'beforeunload').length

  const first = watchPageUnload()
  const second = watchPageUnload()
  expect(beforeUnloadCalls(add)).toBe(1)

  first()
  expect(beforeUnloadCalls(remove)).toBe(0)
  second()
  second()
  expect(beforeUnloadCalls(remove)).toBe(1)
})

test('waitForPageToStay resolves on the first stay event', async () => {
  const stop = watchPageUnload()
  window.dispatchEvent(new Event('beforeunload'))
  stop()

  const stayed = vi.fn()
  waitForPageToStay().then(stayed)
  await Promise.resolve()
  expect(stayed).not.toHaveBeenCalled()

  window.dispatchEvent(new Event('keydown'))
  await vi.waitFor(() => expect(stayed).toHaveBeenCalled())
})

test('waitForPageToStay resolves at once if the page already stayed', async () => {
  const stop = watchPageUnload()
  window.dispatchEvent(new Event('beforeunload'))
  // The page stays before the cancelled import settles.
  window.dispatchEvent(new Event('pointerdown'))
  expect(stop()).toBe(true)

  const stayed = vi.fn()
  waitForPageToStay().then(stayed)
  await vi.waitFor(() => expect(stayed).toHaveBeenCalled())
})
