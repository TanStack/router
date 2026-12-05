import * as Vue from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { StartClient } from './StartClient'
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
