import * as React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { createFromReadableStream as browserDecode } from '@vitejs/plugin-rsc/browser'

import { CompositeComponent } from '../src/CompositeComponent'
import { createCompositeFromStream } from '../src/createServerComponentFromStream'

vi.mock('@vitejs/plugin-rsc/browser', () => ({
  createFromReadableStream: vi.fn(),
}))

// React 19.3+ logs its "conditional use()" warning at most once per module
// instance, so this file holds a single case.

afterEach(() => {
  vi.restoreAllMocks()
})

it('calls use() on every render when the page updates while a server component decodes', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  const decoded = Promise.withResolvers<React.ReactNode>()
  vi.mocked(browserDecode).mockReturnValue(decoded.promise)
  const src = createCompositeFromStream(new ReadableStream<Uint8Array>())

  let navigate!: () => void
  let finishLoading!: () => void
  function Status() {
    const [status, setStatus] = React.useState('loading')
    finishLoading = () => setStatus('idle')
    return <p>{status}</p>
  }
  function App() {
    const [navigated, setNavigated] = React.useState(false)
    navigate = () => React.startTransition(() => setNavigated(true))
    return (
      <>
        <Status />
        {navigated ? <CompositeComponent src={src as any} /> : <p>Home</p>}
      </>
    )
  }

  render(<App />)
  await act(async () => {
    navigate()
  })
  await act(async () => {
    finishLoading()
  })
  expect(screen.queryByText('Decoded')).toBeNull()

  await act(async () => {
    decoded.resolve(<p>Decoded</p>)
  })

  expect(screen.getByText('Decoded')).toBeTruthy()
  expect(consoleError).not.toHaveBeenCalled()
})
