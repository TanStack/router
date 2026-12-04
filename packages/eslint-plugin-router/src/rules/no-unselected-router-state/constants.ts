export const REACT_ROUTER_PACKAGE = '@tanstack/react-router'

export const stateHooksRequiringSelect = [
  'useRouterState',
  'useMatches',
  'useChildMatches',
  'useParentMatches',
] as const

export type StateHookRequiringSelect =
  (typeof stateHooksRequiringSelect)[number]
