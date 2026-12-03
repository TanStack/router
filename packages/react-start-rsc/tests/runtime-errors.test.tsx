// The RSC runtime's refusals: tagged `[tanstack-start]` in development, the compact `invariant()` failure in production.
import { describe, expect, test, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ClientSlot } from '../src/ClientSlot'
import { SlotProvider } from '../src/SlotContext'

// (the decoder of a stream the adapter is never handed here: its virtual
// modules are a bundler's)
vi.mock('@vitejs/plugin-rsc/browser', () => ({
  createFromReadableStream: () => null,
}))

const refusals = {
  'ClientSlot outside a SlotProvider': () =>
    render(<ClientSlot slot="test" args={[]} />),
  'ClientSlot of a missing slot, strict': () =>
    render(
      <SlotProvider implementations={{}} strict={true}>
        <ClientSlot slot="missing" args={[]} />
      </SlotProvider>,
    ),
  'the client serialization adapter asked to serialize': async () => {
    const { rscSerializationAdapter } =
      await import('../src/serialization.client')
    const [adapter] = rscSerializationAdapter()
    return (
      adapter as { toSerializable: (value: unknown) => unknown }
    ).toSerializable({})
  },
}

/** The message `refuse` throws (React logs a render's error: silenced). */
async function thrown(refuse: () => unknown): Promise<string> {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    await refuse()
  } catch (error) {
    return (error as Error).message
  }
  return 'no error'
}

describe.each(Object.entries(refusals))('%s', (_, refuse) => {
  test('development: a tagged message', async () => {
    expect(await thrown(refuse)).toMatch(/^\[tanstack-start\] /)
  })

  test('production: the invariant failure', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(await thrown(refuse)).toBe('Invariant failed')
  })
})
