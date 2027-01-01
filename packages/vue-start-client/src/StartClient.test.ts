import * as Vue from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { StartClient } from './StartClient'
import { hydrationTsr } from './hydrateStart'
import type { AnyRouter } from '@tanstack/router-core'

vi.mock('@tanstack/vue-router', () => ({
  RouterProvider: () => null,
}))

afterEach(() => {
  delete window.$_TSR
})

test('signals the $_TSR that it mounted with', async () => {
  const hydrated = vi.fn()
  const next = vi.fn()
  window.$_TSR = { h: hydrated } as any

  const app = Vue.createApp(StartClient, { router: {} as AnyRouter })
  app.mount(document.createElement('div'))
  window.$_TSR = { h: next } as any
  await Vue.nextTick()

  expect(hydrated).toHaveBeenCalledTimes(1)
  expect(next).not.toHaveBeenCalled()
  app.unmount()
})

test('signals the $_TSR that hydration started with, not the one current at mount', async () => {
  const router = {} as AnyRouter
  const started = vi.fn()
  const next = vi.fn()
  hydrationTsr.set(router, { h: started } as any)
  window.$_TSR = { h: next } as any

  const app = Vue.createApp(StartClient, { router })
  app.mount(document.createElement('div'))
  await Vue.nextTick()

  expect(started).toHaveBeenCalledTimes(1)
  expect(next).not.toHaveBeenCalled()
  app.unmount()
})

test('does not keep the $_TSR that hydration started with once mounted', async () => {
  const router = {} as AnyRouter
  hydrationTsr.set(router, { h: vi.fn() } as any)

  const app = Vue.createApp(StartClient, { router })
  app.mount(document.createElement('div'))
  await Vue.nextTick()

  expect(hydrationTsr.has(router)).toBe(false)
  app.unmount()
})
