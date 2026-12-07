import { describe, expect, test, vi } from 'vitest'
import { NativeScriptErrorComponent } from '../src/fallbacks'
import type * as React from 'react'

type ElementWithChildren = React.ReactElement<{
  children: Array<React.ReactElement<Record<string, any>>>
}>

function renderErrorScreen(error: unknown, reset = vi.fn()) {
  const screen = NativeScriptErrorComponent({
    error: error as Error,
    reset,
  }) as ElementWithChildren
  const [, message, retry] = screen.props.children
  return { message: message!.props.text, retry: retry!.props.onTap }
}

describe('NativeScriptErrorComponent', () => {
  test('renders thrown values that have no string conversion', () => {
    expect(renderErrorScreen(Object.create(null)).message).toBeTypeOf('string')
    expect(renderErrorScreen(new Error('offline')).message).toBe('offline')
  })
})
