import { expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { TanStackRouterDevtoolsPanelCore } from '../src'

test('exploring and closing an embedded panel does not submit its host form', async () => {
  const router = new RouterCore(
    { routeTree: new BaseRootRoute({}), isServer: false },
    () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }),
  )
  const setIsOpen = vi.fn()
  const panel = new TanStackRouterDevtoolsPanelCore({
    router,
    routerState: router.state,
    setIsOpen,
  })
  const form = document.createElement('form')
  const submit = vi.fn((event: SubmitEvent) => event.preventDefault())
  form.addEventListener('submit', submit)
  document.body.append(form)
  panel.mount(form)

  try {
    const explorer = await vi.waitUntil(
      () =>
        form.querySelector<HTMLButtonElement>('.tsrd-explorer-expand-button'),
      { timeout: 10_000 },
    )
    explorer.click()
    form
      .querySelector<HTMLButtonElement>(
        '[aria-label="Close TanStack Router Devtools"]',
      )!
      .click()
    expect(setIsOpen).toHaveBeenCalledWith(false)
    expect(submit).not.toHaveBeenCalled()
  } finally {
    panel.unmount()
    router.history.destroy()
    form.remove()
    window.localStorage.clear()
  }
}, 30000)
