import { RuleTester } from '@typescript-eslint/rule-tester'

import {
  name,
  rule,
} from '../rules/require-structural-sharing/require-structural-sharing.rule'

const ruleTester = new RuleTester()

ruleTester.run(name, rule, {
  valid: [
    // Stable primitive and existing reference selectors
    {
      name: 'select returning primitive property',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const pathname = useRouterState({
          select: (state) => state.location.pathname,
        })
      `,
    },
    {
      name: 'select returning fallback primitive',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const pattern = useRouterState({
          select: (state) => state.matches[state.matches.length - 1]?.fullPath ?? '/',
        })
      `,
    },
    {
      name: 'select returning array element via find',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const match = useMatches({
          select: (matches) => matches.find((m) => m.routeId === '/users'),
        })
      `,
    },
    {
      name: 'select returning primitive derived from array chain',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const ids = useMatches({
          select: (matches) => matches.map((m) => m.id).join(','),
        })
        const count = useMatches({
          select: (matches) => matches.filter(Boolean).length,
        })
        const hasRoot = useMatches({
          select: (matches) => matches.map((m) => m.id).includes('__root__'),
        })
      `,
    },
    {
      name: 'select returning length of Object.keys',
      code: `
        import { useSearch } from '@tanstack/react-router'
        const keyCount = useSearch({
          from: '/items',
          select: (search) => Object.keys(search).length,
        })
      `,
    },
    {
      name: 'select calling slice or concat on known string properties or strings',
      code: `
        import { useLocation, useRouterState } from '@tanstack/react-router'
        const strippedPath = useLocation({
          select: (loc) => loc.pathname.slice(1),
        })
        const strippedHash = useLocation({
          select: (loc) => loc.hash.slice(1),
        })
        const joinedHref = useRouterState({
          select: (state) => state.location.href.concat('#top'),
        })
        const trimmedSlice = useLocation({
          select: (loc) => loc.pathname.trim().slice(1),
        })
        const literalConcat = useLocation({
          select: (loc) => '/prefix'.concat(loc.pathname),
        })
      `,
    },

    // Explicit structuralSharing: true or false
    {
      name: 'explicit structuralSharing: true',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const summary = useRouterState({
          select: (state) => ({
            pathname: state.location.pathname,
            routePattern: state.matches[state.matches.length - 1]?.fullPath ?? '/',
            isLoading: state.isLoading,
          }),
          structuralSharing: true,
        })
      `,
    },
    {
      name: 'explicit structuralSharing: false opt-out for non-serializable values',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const ids = useMatches({
          select: (matches) => new Set(matches.map((m) => m.id)),
          structuralSharing: false,
        })
      `,
    },
    {
      name: 'explicit dynamic structuralSharing expression',
      code: `
        import { useLocation } from '@tanstack/react-router'
        const result = useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          structuralSharing: enableSharing,
        })
      `,
    },
    {
      name: 'string literal key for structuralSharing',
      code: `
        import { useLocation } from '@tanstack/react-router'
        const result = useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          'structuralSharing': true,
        })
      `,
    },

    // Spreads and non-inline selectors
    {
      name: 'options object containing spread',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const summary = useRouterState({
          ...sharedOpts,
          select: (state) => ({ pathname: state.location.pathname }),
        })
      `,
    },
    {
      name: 'dynamic options identifier',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const summary = useRouterState(opts)
      `,
    },
    {
      name: 'non-inline select function reference',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const summary = useRouterState({ select: selectRouteSummary })
      `,
    },

    // Block body returning stable values or outer constants
    {
      name: 'block body returning outer constant reference',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const EMPTY: Array<never> = []
        const result = useMatches({
          select: (matches) => {
            if (matches.length === 0) {
              return EMPTY
            }
            return matches
          },
        })
      `,
    },
    {
      name: 'block body with nested callback returning fresh object does not trigger',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const match = useMatches({
          select: (matches) => {
            const makeTarget = () => ({ id: 'root' })
            return matches.find((m) => {
              const target = makeTarget()
              return m.id === target.id
            })
          },
        })
      `,
    },
    {
      name: 'block body returning local const with stable initializer',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const first = useMatches({
          select: (matches) => {
            const firstMatch = matches[0]
            return firstMatch
          },
        })
      `,
    },

    // Hooks without structuralSharing option
    {
      name: 'useRouteContext is not checked',
      code: `
        import { useRouteContext } from '@tanstack/react-router'
        const ctx = useRouteContext({
          from: '/',
          select: (c) => ({ user: c.user }),
        })
      `,
    },

    // Non-React TanStack Router packages ignored
    {
      name: '@tanstack/solid-router ignored',
      code: `
        import { useRouterState, useSearch } from '@tanstack/solid-router'
        import * as SolidRouter from '@tanstack/solid-router'
        useRouterState({ select: (s) => ({ pathname: s.location.pathname }) })
        useSearch({ from: '/', select: (s) => ({ page: s.page }) })
        SolidRouter.useMatches({ select: (m) => m.map((x) => x.id) })
      `,
    },
    {
      name: '@tanstack/vue-router ignored',
      code: `
        import { useRouterState } from '@tanstack/vue-router'
        useRouterState({ select: (s) => ({ pathname: s.location.pathname }) })
      `,
    },

    // Non-TanStack Router imports and local declarations
    {
      name: 'unrelated package import ignored',
      code: `
        import { useRouterState } from 'other-router'
        useRouterState({ select: (s) => ({ a: s.a }) })
      `,
    },
    {
      name: 'local function ignored',
      code: `
        function useLocation(opts: any) {
          return opts
        }
        useLocation({ select: (l: any) => ({ pathname: l.pathname }) })
      `,
    },

    // Lexical shadowing
    {
      name: 'parameter shadows named import',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function Comp(useRouterState: any) {
          return useRouterState({ select: (s: any) => ({ a: s.a }) })
        }
      `,
    },
    {
      name: 'local const shadows aliased import',
      code: `
        import { useLocation as useLoc } from '@tanstack/react-router'
        function Comp() {
          const useLoc = (opts: any) => opts
          return useLoc({ select: (l: any) => ({ pathname: l.pathname }) })
        }
      `,
    },
    {
      name: 'parameter shadows namespace import',
      code: `
        import * as Router from '@tanstack/react-router'
        function Comp(Router: any) {
          return Router.useSearch({ from: '/', select: (s: any) => ({ q: s.q }) })
        }
      `,
    },
  ],

  invalid: [
    // Real-world multi-field selector pattern
    {
      name: 'real-world useRouterState returning fresh object literal',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const summary = useRouterState({
          select: (state) => ({
            pathname: state.location.pathname,
            routePattern: state.matches[state.matches.length - 1]?.fullPath ?? '/',
            isLoading: state.isLoading,
          }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },

    // Coverage across all 10 selector hooks
    {
      name: 'useMatches returning fresh array via map',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const ids = useMatches({
          select: (matches) => matches.map((m) => m.id),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useMatches' },
        },
      ],
    },
    {
      name: 'useChildMatches returning filtered array',
      code: `
        import { useChildMatches } from '@tanstack/react-router'
        const active = useChildMatches({
          select: (matches) => matches.filter((m) => m.status === 'success'),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useChildMatches' },
        },
      ],
    },
    {
      name: 'useParentMatches returning sliced array',
      code: `
        import { useParentMatches } from '@tanstack/react-router'
        const parents = useParentMatches({
          select: (matches) => matches.slice(1),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useParentMatches' },
        },
      ],
    },
    {
      name: 'useLocation returning object literal',
      code: `
        import { useLocation } from '@tanstack/react-router'
        const loc = useLocation({
          select: (location) => ({
            pathname: location.pathname,
            hash: location.hash,
          }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
      ],
    },
    {
      name: 'useMatch returning object literal',
      code: `
        import { useMatch } from '@tanstack/react-router'
        const info = useMatch({
          from: '/posts/$postId',
          select: (match) => ({ id: match.id, status: match.status }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useMatch' },
        },
      ],
    },
    {
      name: 'useParams returning array literal',
      code: `
        import { useParams } from '@tanstack/react-router'
        const tuple = useParams({
          from: '/$org/$repo',
          select: (params) => [params.org, params.repo],
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useParams' },
        },
      ],
    },
    {
      name: 'useSearch returning object literal',
      code: `
        import { useSearch } from '@tanstack/react-router'
        const paging = useSearch({
          from: '/issues',
          select: (search) => ({ page: search.page, sort: search.sort }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useSearch' },
        },
      ],
    },
    {
      name: 'useLoaderData returning mapped array',
      code: `
        import { useLoaderData } from '@tanstack/react-router'
        const names = useLoaderData({
          from: '/users',
          select: (data) => data.users.map((u) => u.name),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
      ],
    },
    {
      name: 'useLoaderDeps returning object literal',
      code: `
        import { useLoaderDeps } from '@tanstack/react-router'
        const deps = useLoaderDeps({
          from: '/users',
          select: (d) => ({ filter: d.filter }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderDeps' },
        },
      ],
    },

    // Array-producing methods
    {
      name: 'concat, flat, flatMap, split, and optional-chained map',
      code: `
        import { useMatches, useLocation } from '@tanstack/react-router'
        useMatches({ select: (m) => m.concat(extra) })
        useMatches({ select: (m) => m.flat() })
        useMatches({ select: (m) => m.flatMap((x) => x.meta ?? []) })
        useLocation({ select: (l) => l.pathname.split('/') })
        useMatches({ select: (m) => m?.map((x) => x.id) })
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
      ],
    },

    // Static Object.* and Array.* methods
    {
      name: 'Object.keys, values, entries, fromEntries, assign and Array.from',
      code: `
        import { useSearch, useMatches } from '@tanstack/react-router'
        useSearch({ from: '/', select: (s) => Object.keys(s) })
        useSearch({ from: '/', select: (s) => Object.values(s) })
        useSearch({ from: '/', select: (s) => Object.entries(s) })
        useSearch({ from: '/', select: (s) => Object.fromEntries(entries) })
        useSearch({ from: '/', select: (s) => Object.assign({}, s) })
        useMatches({ select: (m) => Array.from(m) })
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
      ],
    },

    // Constructors
    {
      name: 'new Map, Set, Array, Object',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({ select: (m) => new Map(m.map((x) => [x.id, x])) })
        useMatches({ select: (m) => new Set(m.map((x) => x.id)) })
        useMatches({ select: (m) => new Array(m.length) })
        useMatches({ select: (m) => new Object(m) })
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
      ],
    },

    // Block bodies, function expressions, method shorthand, and local consts
    {
      name: 'arrow block body with return object',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        useRouterState({
          select: (state) => {
            if (state.isLoading) {
              return null
            }
            return { pathname: state.location.pathname }
          },
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },
    {
      name: 'function expression and method shorthand',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        useRouterState({
          select: function (state) {
            return [state.location.pathname, state.isLoading]
          },
        })
        useRouterState({
          select(state) {
            return { isLoading: state.isLoading }
          },
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },
    {
      name: 'block body returning local const initialized to fresh object or array',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({
          select: (matches) => {
            const ids = matches.map((m) => m.id)
            return ids
          },
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useMatches' },
        },
      ],
    },

    // TypeScript wrappers and ternary/logical expressions
    {
      name: 'TypeScript as and satisfies wrappers',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        type Summary = { pathname: string }
        useRouterState({
          select: (state) => ({ pathname: state.location.pathname }) as const,
        })
        useRouterState({
          select: (state) =>
            ({ pathname: state.location.pathname }) satisfies Summary,
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },
    {
      name: 'ternary and logical branches returning fresh references',
      code: `
        import { useRouterState, useSearch } from '@tanstack/react-router'
        useRouterState({
          select: (state) => (state.isLoading ? { loading: true } : null),
        })
        useSearch({
          from: '/items',
          select: (search) => search.tags ?? [],
        })
        useSearch({
          from: '/items',
          select: (search) => search.filters || {},
        })
        useRouterState({
          select: (state) => state.isLoading && { loading: true },
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },

    // Explicit structuralSharing: undefined
    {
      name: 'explicit structuralSharing: undefined is treated as omitted',
      code: `
        import { useLocation } from '@tanstack/react-router'
        useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          structuralSharing: undefined,
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
      ],
    },

    // Aliased and namespace imports
    {
      name: 'aliased named import flagged with original hook name',
      code: `
        import { useSearch as useRouterSearch } from '@tanstack/react-router'
        useRouterSearch({
          from: '/items',
          select: (s) => ({ page: s.page }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useSearch' },
        },
      ],
    },
    {
      name: 'namespace import flagged',
      code: `
        import * as Router from '@tanstack/react-router'
        Router.useLocation({
          select: (l) => ({ pathname: l.pathname }),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
      ],
    },
    {
      name: 'local type declaration does not shadow runtime import',
      code: `
        import { useLocation } from '@tanstack/react-router'
        function Comp() {
          type useLocation = string
          return useLocation({
            select: (l) => ({ pathname: l.pathname }),
          })
        }
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
      ],
    },
  ],
})
