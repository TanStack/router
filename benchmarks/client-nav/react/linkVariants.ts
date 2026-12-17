import { intent, preloadPlan } from '@tanstack/react-router/triggers'
import {
  FutureLink,
  activeLink,
} from '../../../packages/react-router/experimental/futureLink'
import type {
  LinkComponentProps,
  RegisteredRouter,
} from '@tanstack/react-router'

export type LinkVariant =
  | 'legacy'
  | 'plain'
  | 'active'
  | 'intent'
  | 'active-intent'
type FixtureLink = <const TTo extends string>(
  props: LinkComponentProps<'a', RegisteredRouter, string, TTo> & {
    active?: ReturnType<typeof activeLink>
    preload?: false
    mask?: never
  },
) => React.ReactNode

const activeProps = { className: 'active-link' }
const inactiveProps = { className: 'inactive-link' }
const exact = { exact: true }
const ignoreSearch = { includeSearch: false }
// Vite folds these branches before the first render. In particular, the
// historical build keeps its original inline props and no extra spreads.
export const future = import.meta.env.MODE !== 'production'
export const track = import.meta.env.MODE === 'active'
export const Link: FixtureLink = FutureLink
const plan = preloadPlan({ data: intent({ delay: 50 }) })
export let defaultPreload: typeof plan = false
export const linkProps = {
  normal: activeLink(),
  styled: activeLink({ activeProps }),
  exact: activeLink(exact),
  selected: activeLink({ ...exact, activeProps }),
  grid: activeLink({ ...exact, activeProps, inactiveProps }),
  search: activeLink(ignoreSearch),
  list: activeLink({ ...ignoreSearch, activeProps }),
}
export function selectLinks(variant: LinkVariant) {
  defaultPreload =
    variant === 'intent' || variant === 'active-intent' ? plan : false
  return {
    future: Link === FutureLink,
    active: track,
    intent: !!defaultPreload,
  }
}
