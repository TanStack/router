import { StrictMode } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { act } from '@testing-library/react'
import {
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import { expect, test, vi } from 'vitest'
import { StartClient } from '../StartClient'

const coreHydrateStart = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/start-client-core/client', () => ({
  hydrateStart: coreHydrateStart,
}))

test('reuses one startup promise and hydrates the existing button in StrictMode', async () => {
  const click = vi.fn()
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: createRootRoute({
      component: () => <button onClick={click}>Ready</button>,
    }),
  })
  await router.load()
  const startup = createControlledPromise<typeof router>()
  coreHydrateStart.mockReturnValue(startup)
  const container = document.createElement('div')
  container.innerHTML = renderToString(<RouterProvider router={router} />)
  const button = container.querySelector('button')!
  const onRecoverableError = vi.fn()
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const diagnostics = vi.spyOn(console, 'error')
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => {
      root = hydrateRoot(
        container,
        <StrictMode>
          <StartClient />
        </StrictMode>,
        { onRecoverableError },
      )
    })
    expect(coreHydrateStart).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button')).toBe(button)

    await act(async () => startup.resolve(router))
    expect(coreHydrateStart).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button')).toBe(button)
    button.click()
    expect(click).toHaveBeenCalledTimes(1)
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(diagnostics).not.toHaveBeenCalled()
  } finally {
    await act(async () => root?.unmount())
    router.history.destroy()
    diagnostics.mockRestore()
    scroll.mockRestore()
  }
})
