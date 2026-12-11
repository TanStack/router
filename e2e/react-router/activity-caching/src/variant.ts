export const variants = [
  'cold',
  'default',
  'history',
  'opt-in',
  'custom-evict',
] as const
export type Variant = (typeof variants)[number]

export const variantDescriptions: Record<Variant, string> = {
  cold: 'No <Activity> (classic Outlet) — A/B baseline',
  default: 'createActivityOutlet() + activityPrerender(), restore: always',
  history: "restore: 'history' (Back/Forward only)",
  'opt-in': "defaultActivity: false + activityPrerender({ mode: 'opt-in' })",
  'custom-evict': 'custom evict callback + matchCache caps + gcTime: 0',
}

const VARIANT_STORAGE_KEY = 'tanstack-router-activity-variant'

/** A runtime override (HUD switcher) wins over the build-time variant. */
export const variant = (localStorage.getItem(VARIANT_STORAGE_KEY) ??
  import.meta.env.VITE_ACTIVITY_VARIANT ??
  'default') as Variant

export function switchVariant(next: Variant) {
  localStorage.setItem(VARIANT_STORAGE_KEY, next)
  location.reload()
}
