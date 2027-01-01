import { hydrateStart as coreHydrateStart } from '@tanstack/start-client-core/client'
import type { AnyRouter } from '@tanstack/router-core'

/**
 * Solid-specific wrapper for hydrateStart that signals hydration completion
 */
export function hydrateStart(): Promise<AnyRouter> {
  const tsr = window.$_TSR
  return coreHydrateStart().finally(() => tsr?.h())
}
