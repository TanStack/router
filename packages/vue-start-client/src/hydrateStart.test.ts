import { afterEach, expect, test, vi } from 'vitest'
import { hydrateStart, hydrationTsr } from './hydrateStart'

const coreHydrateStart = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/start-client-core/client', () => ({
  hydrateStart: coreHydrateStart,
}))

afterEach(() => {
  delete window.$_TSR
  coreHydrateStart.mockReset()
})

test('signals streaming cleanup without hiding a hydration failure', async () => {
  const error = new Error('hydration failed')
  coreHydrateStart.mockRejectedValue(error)
  const hydrated = vi.fn()
  window.$_TSR = { h: hydrated } as any

  await expect(hydrateStart()).rejects.toBe(error)
  expect(hydrated).toHaveBeenCalledTimes(1)
})

test('signals the $_TSR that hydration started with when it fails', async () => {
  const error = new Error('hydration failed')
  let reject!: (reason: unknown) => void
  coreHydrateStart.mockReturnValue(new Promise((_, r) => (reject = r)))
  const hydrated = vi.fn()
  const next = vi.fn()
  window.$_TSR = { h: hydrated } as any

  const hydration = hydrateStart()
  window.$_TSR = { h: next } as any
  reject(error)

  await expect(hydration).rejects.toBe(error)
  expect(hydrated).toHaveBeenCalledTimes(1)
  expect(next).not.toHaveBeenCalled()
})

test('records the $_TSR that hydration started with for StartClient', async () => {
  const router = {}
  let resolve!: (value: unknown) => void
  coreHydrateStart.mockReturnValue(new Promise((r) => (resolve = r)))
  const started = { h: vi.fn() }
  window.$_TSR = started as any

  const hydration = hydrateStart()
  window.$_TSR = { h: vi.fn() } as any
  resolve(router)

  expect(await hydration).toBe(router)
  expect(hydrationTsr.get(router as any)).toBe(started)
})
