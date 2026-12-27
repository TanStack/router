import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { Await } from '../src/awaited'

afterEach(cleanup)

describe('Await', () => {
  it.each([
    ['zero', 0],
    ['false', false],
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
  ])('renders a resolved %s value', async (_name, value) => {
    const children = vi.fn(() => <span>resolved</span>)

    render(() => (
      <Await promise={Promise.resolve(value)} fallback={<span>pending</span>}>
        {children}
      </Await>
    ))

    await waitFor(() => {
      expect(children).toHaveBeenCalledOnce()
    })
    expect(children).toHaveBeenCalledWith(value)
  })

  it('renders the result of a new promise', async () => {
    const [promise, setPromise] = createSignal(Promise.resolve('first'))

    render(() => <Await promise={promise()}>{(value) => <p>{value}</p>}</Await>)
    expect(await screen.findByText('first')).toBeInTheDocument()

    setPromise(Promise.resolve('second'))
    expect(await screen.findByText('second')).toBeInTheDocument()
    expect(screen.queryByText('first')).not.toBeInTheDocument()
  })
})
