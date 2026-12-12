export const variants = [
  'cold',
  'default',
  'fresh',
  'opt-in',
  'custom-evict',
] as const
export type Variant = (typeof variants)[number]

export const variantDescriptions: Record<Variant, string> = {
  cold: 'No <Activity> (classic Outlet) — A/B baseline',
  default: "createViewCacheOutlet() + viewCachePrerender(), revisit: 'reuse'",
  fresh: "revisit: 'fresh' (links mount new views, Back/Forward restore)",
  'opt-in': "defaultViewCache: false + viewCachePrerender({ mode: 'opt-in' })",
  'custom-evict': 'custom evict callback + matchCache caps + gcTime: 0',
}

const VARIANT_STORAGE_KEY = 'tanstack-router-view-cache-variant'

/** A runtime override (HUD switcher) wins over the build-time variant. */
export const variant = (localStorage.getItem(VARIANT_STORAGE_KEY) ??
  import.meta.env.VITE_VIEW_CACHE_VARIANT ??
  'default') as Variant

export function switchVariant(next: Variant) {
  localStorage.setItem(VARIANT_STORAGE_KEY, next)
  location.reload()
}
