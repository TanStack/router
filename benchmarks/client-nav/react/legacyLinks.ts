// No imports from the opt-in entries, even when building against older revisions.
export { Link } from '@tanstack/react-router'
export const future = false
export const track = false
export const linkProps = {}
export const defaultPreloadPlan = undefined
export let defaultPreload: 'intent' | undefined
export function selectLinks(variant: string) {
  defaultPreload = variant === 'legacy-intent' ? 'intent' : undefined
  return { future: false, active: true, intent: !!defaultPreload }
}
