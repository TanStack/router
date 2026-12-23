import { intent, preloadPlan } from '@tanstack/react-router/triggers'
import { Link as LegacyLink } from '@tanstack/react-router'
import { Link, activeLink } from '@tanstack/react-router/future'

export type LinkVariant =
  | 'legacy'
  | 'legacy-intent'
  | 'plain'
  | 'active'
  | 'intent'
  | 'active-intent'

const activeProps = { className: 'active-link' }
const defaultClass = { className: 'active' }
const inactiveProps = { className: 'inactive-link' }
const exact = { exact: true }
const ignoreSearch = { includeSearch: false }
// Vite folds these branches before the first render. In particular, the
// historical build keeps its original inline props and no extra spreads.
export const future = import.meta.env.MODE !== 'production'
export const track = import.meta.env.MODE === 'active'
export { Link }
const plan = preloadPlan({ data: intent({ delay: 50 }) })
export const defaultPreload = undefined
export let defaultPreloadPlan: typeof plan = false
export const linkProps = {
  normal: activeLink({ activeProps: defaultClass, ariaCurrent: 'page' }),
  styled: activeLink({ activeProps, ariaCurrent: 'page' }),
  exact: activeLink({ ...exact, activeProps: defaultClass }),
  selected: activeLink({ ...exact, activeProps }),
  grid: activeLink({ ...exact, activeProps, inactiveProps }),
  search: activeLink({
    ...ignoreSearch,
    activeProps: defaultClass,
    ariaCurrent: 'page',
  }),
  list: activeLink({ ...ignoreSearch, activeProps, ariaCurrent: 'page' }),
}
export function selectLinks(variant: LinkVariant) {
  defaultPreloadPlan =
    variant === 'intent' || variant === 'active-intent' ? plan : false
  return {
    future: !Object.is(Link, LegacyLink),
    active: track,
    intent: !!defaultPreloadPlan,
  }
}
