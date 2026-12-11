import { describe, expect, test, vi } from 'vitest'
import { NativeScriptErrorComponent } from '../src/fallbacks'
import type * as React from 'react'

const router = vi.hoisted(() => ({
  invalidate: vi.fn(() => Promise.resolve()),
}))

vi.mock('@tanstack/react-router/native', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => router,
}))

type ElementWithChildren = React.ReactElement<{
  children: Array<React.ReactElement<Record<string, any>>>
}>

function renderErrorScreen(error: unknown, reset = vi.fn()) {
  const screen = NativeScriptErrorComponent({
    error: error as Error,
    reset,
  }) as unknown as ElementWithChildren
  const [, message, retry] = screen.props.children
  return { message: message!.props.text, retry: retry!.props.onTap }
}

describe('NativeScriptErrorComponent', () => {
  test('renders thrown values that have no string conversion', () => {
    expect(renderErrorScreen(Object.create(null)).message).toBeTypeOf('string')
    expect(renderErrorScreen(new Error('offline')).message).toBe('offline')
  })

  test('reloads the router before resetting the boundary', () => {
    const calls: Array<string> = []
    router.invalidate.mockImplementationOnce(() => {
      calls.push('invalidate')
      return Promise.resolve()
    })
    const reset = vi.fn(() => {
      calls.push('reset')
    })

    renderErrorScreen(new Error('offline'), reset).retry()

    expect(calls).toEqual(['invalidate', 'reset'])
  })
})
