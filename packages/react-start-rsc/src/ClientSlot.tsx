'use client'

import { invariant } from '@tanstack/router-core'
import { useSlotContext } from './SlotContext'

export interface ClientSlotProps {
  slot: string
  args: Array<unknown>
}

export function ClientSlot({ slot, args }: ClientSlotProps) {
  const ctx = useSlotContext()

  if (!ctx) {
    if (process.env.NODE_ENV !== 'production') {
      throw new Error(
        '[tanstack-start] ClientSlot must be rendered within SlotProvider',
      )
    }
    invariant()
  }

  const impl = ctx.implementations[slot]

  // No implementation provided
  if (impl === undefined) {
    if (ctx.strict) {
      if (process.env.NODE_ENV !== 'production') {
        throw new Error(
          `[tanstack-start] Missing slot implementation for "${slot}"`,
        )
      }
      invariant()
    }
    return null
  }

  // For children slot or any non-function value, render directly
  if (typeof impl !== 'function') {
    return <>{impl}</>
  }

  // Render function with args
  return <>{impl(...args)}</>
}
