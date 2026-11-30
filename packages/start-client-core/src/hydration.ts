import { hydrateIdAttribute } from './hydration/constants'

export { condition } from './hydration/condition'
export type { HydrationCondition } from './hydration/condition'
/** @internal */
export {
  hydrateIdAttribute,
  hydrateInteractionEventsAttribute,
  hydrateWhenAttribute,
} from './hydration/constants'
// @internal
export const hydrateIdSelector = `[${hydrateIdAttribute}]`
export { idle } from './hydration/idle'
export type { IdleHydrationOptions } from './hydration/idle'
export { interaction } from './hydration/interaction'
export { load } from './hydration/load'
export { media } from './hydration/media'
export { never } from './hydration/never'
/** @internal */
export {
  clearResolvedGateIdsInMarker,
  createResolvedGate,
  getFallbackHtml,
  getMarkerGate,
  getOrCreateGate,
  onGateResolve,
  releaseGate,
  resolveHydrationMarker,
  retainGate,
  runHydrationStrategyCleanup,
  saveFallbackHtml,
  waitForHydrationPrefetchStrategy,
} from './hydration/runtime'
/** @internal */
export { withHydrationRenderer } from './hydration/renderer'
export { visible } from './hydration/visible'
/** @internal */
export { listenForDelegatedHydrationIntent } from './hydration/interaction'
export type { VisibleHydrationOptions } from './hydration/visible'
/** @internal */
export type { HydrationGateRecord } from './hydration/runtime'
/** @internal */
export type { HydrationStrategyWithRenderer } from './hydration/renderer'
export type {
  HydrationInteractionEvent,
  HydrationInteractionEvents,
  HydrationPrefetchContext,
  HydrationPrefetchFunction,
  HydrationPrefetchWhen,
  HydrationPrefetchStrategy,
  HydrationPrefetchWaitReason,
  HydrationStrategy,
  HydrationStrategyTypes,
  HydrationWhen,
} from './hydration/types'
/** @internal */
export type {
  HydrationMarkerAttributes,
  HydrationRuntimeContext,
  HydrationRuntimeGate,
} from './hydration/types'
