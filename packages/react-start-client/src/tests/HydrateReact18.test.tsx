import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Hydrate } from '../Hydrate'
import { interaction } from '../hydration'
import type * as React from 'react'

// Without focus in the document, jsdom's `:hover` matches every element
document.hasFocus = () => true

// React 18 has no `use()`
vi.mock('react', async (importOriginal) => {
  const { use: _use, ...react } = await importOriginal<typeof React>()
  return react
})

it('replaces a copy of the server HTML after a press', async () => {
  const onClick = vi.fn()
  const renderIsland = () => (
    <Hydrate when={interaction()}>
      <button onClick={onClick}>Save</button>
    </Hydrate>
  )
  const container = document.createElement('div')
  document.body.append(container)
  vi.stubGlobal('window', undefined)
  container.innerHTML = renderToString(renderIsland())
  vi.unstubAllGlobals()
  const root = await act(async () => hydrateRoot(container, renderIsland()))

  try {
    // Another render before hydration replaces the server HTML with a copy.
    await act(async () => root.render(renderIsland()))
    const copy = screen.getByRole('button')
    await act(async () => {
      fireEvent.pointerDown(copy)
      fireEvent.click(copy)
    })

    await waitFor(() => expect(onClick).toHaveBeenCalledTimes(1))
    expect(copy.isConnected).toBe(false)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
