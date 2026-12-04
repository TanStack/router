export const REACT_ROUTER_PACKAGE = '@tanstack/react-router'

export const selectorHooks = [
  'useRouterState',
  'useMatches',
  'useChildMatches',
  'useParentMatches',
  'useLocation',
  'useMatch',
  'useParams',
  'useSearch',
  'useLoaderData',
  'useLoaderDeps',
] as const

export type SelectorHook = (typeof selectorHooks)[number]

export const routeBoundSelectorHooks = [
  'useMatch',
  'useSearch',
  'useParams',
  'useLoaderDeps',
  'useLoaderData',
] as const

export const directRouteFactories = [
  'getRouteApi',
  'createRoute',
  'createRootRoute',
] as const

export const curriedRouteFactories = [
  'createFileRoute',
  'createRootRouteWithContext',
  'createLazyFileRoute',
  'createLazyRoute',
] as const

export const REDUCE_METHODS = new Set(['reduce', 'reduceRight'])

export const MAX_HELPER_CALL_DEPTH = 3

export const STATIC_OBJECT_FRESH_METHODS = new Set([
  'keys',
  'values',
  'entries',
  'fromEntries',
  'assign',
])

export const STATIC_ARRAY_FRESH_METHODS = new Set(['from', 'of'])

export const ARRAY_RETURNING_METHODS = new Set([
  'map',
  'filter',
  'flat',
  'flatMap',
  'split',
  'toSorted',
  'toReversed',
  'toSpliced',
])

export const SLICE_OR_CONCAT_METHODS = new Set(['slice', 'concat'])

export const FRESH_CONSTRUCTORS = new Set(['Map', 'Set', 'Array', 'Object'])

export const KNOWN_STRING_PROPERTIES = new Set([
  'pathname',
  'hash',
  'href',
  'searchStr',
  'fullPath',
  'routeId',
  'id',
])

export const KNOWN_STRING_METHODS = new Set([
  'toString',
  'trim',
  'trimStart',
  'trimEnd',
  'toLowerCase',
  'toUpperCase',
  'replace',
  'replaceAll',
  'substring',
  'substr',
  'join',
  'padStart',
  'padEnd',
  'repeat',
  'normalize',
])
