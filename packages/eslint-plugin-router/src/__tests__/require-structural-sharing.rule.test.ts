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

    // Same-file function references and helper calls
    {
      name: 'same-file select function returning stable primitive is allowed',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function selectPathname(state: any) {
          return state.location.pathname
        }
        const selectLoading = (state: any) => state.isLoading
        useRouterState({ select: selectPathname })
        useRouterState({ select: selectLoading })
      `,
    },
    {
      name: 'same-file select function with explicit structuralSharing is allowed',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const selectSummary = (state: any) => ({
          pathname: state.location.pathname,
        })
        useRouterState({ select: selectSummary, structuralSharing: true })
        useRouterState({ select: selectSummary, structuralSharing: false })
      `,
    },
    {
      name: 'mutable let or imported or parameter select function is not flagged',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        import { selectSummary } from './selectors'
        let dynamicSelector = (state: any) => ({ a: state.a })
        function Comp(selectFromProps: (state: any) => unknown) {
          useRouterState({ select: selectSummary })
          useRouterState({ select: dynamicSelector })
          useRouterState({ select: selectFromProps })
        }
      `,
    },
    {
      name: 'same-file helper returning stable primitive or property of helper result',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function getPathname(state: any) {
          return state.location.pathname
        }
        function toLocation(loc: any) {
          return { pathname: loc.pathname }
        }
        useRouterState({ select: (state) => getPathname(state) })
        useRouterState({ select: (state) => toLocation(state.location).pathname })
      `,
    },
    {
      name: 'mutually recursive same-file helpers terminate safely without flagging',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function ping(x: any): any {
          return pong(x)
        }
        function pong(x: any): any {
          return ping(x)
        }
        useRouterState({ select: (state) => ping(state) })
      `,
    },
    {
      name: 'destructured local const inside select is not misread as object literal',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        useRouterState({
          select: (state) => {
            const { pathname } = { pathname: state.location.pathname }
            return pathname
          },
        })
      `,
    },

    // Route.use* and getRouteApi(...).use* valid cases
    {
      name: 'Route.use* with structuralSharing or stable selector is allowed',
      code: `
        import { createFileRoute, getRouteApi } from '@tanstack/react-router'
        export const Route = createFileRoute('/users')({
          component: Users,
        })
        const routeApi = getRouteApi('/posts')
        function Users() {
          const data = Route.useLoaderData({
            select: (d) => ({ items: d.items }),
            structuralSharing: true,
          })
          const search = Route.useSearch({
            select: (s) => s.page,
          })
          const posts = routeApi.useLoaderData({
            select: (d) => ({ count: d.length }),
            structuralSharing: false,
          })
          return { data, search, posts }
        }
      `,
    },
    {
      name: 'Route.useRouteContext is not checked because it has no structuralSharing option',
      code: `
        import { createFileRoute, getRouteApi } from '@tanstack/react-router'
        export const Route = createFileRoute('/users')({})
        const routeApi = getRouteApi('/users')
        Route.useRouteContext({ select: (ctx) => ({ user: ctx.user }) })
        routeApi.useRouteContext({ select: (ctx) => ({ user: ctx.user }) })
      `,
    },
    {
      name: 'Route.use* from non-React adapters or shadowed or unrelated objects ignored',
      code: `
        import { createFileRoute as createSolidFileRoute } from '@tanstack/solid-router'
        import { createFileRoute as createVueFileRoute } from '@tanstack/vue-router'
        import { getRouteApi } from '@tanstack/react-router'
        const SolidRoute = createSolidFileRoute('/solid')({})
        const VueRoute = createVueFileRoute('/vue')({})
        const CustomRoute = makeRoute('/custom')
        SolidRoute.useLoaderData({ select: (d) => ({ id: d.id }) })
        VueRoute.useSearch({ select: (s) => ({ q: s.q }) })
        CustomRoute.useLoaderData({ select: (d) => ({ id: d.id }) })
        function Comp(Route: any) {
          return Route.useLoaderData({ select: (d: any) => ({ id: d.id }) })
        }
        function ShadowedFactory(getRouteApi: any) {
          const api = getRouteApi('/x')
          return api.useLoaderData({ select: (d: any) => ({ id: d.id }) })
        }
      `,
    },

    // .reduce() and .reduceRight() valid cases
    {
      name: 'reduce with primitive initial value or no initial value or derived primitive is allowed',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({
          select: (matches) => matches.reduce((sum, m) => sum + m.id.length, 0),
        })
        useMatches({
          select: (matches) => matches.reduceRight((acc, m) => acc + m.id, ''),
        })
        useMatches({
          select: (matches) => matches.reduce((best, m) => (m.id > best.id ? m : best)),
        })
        useMatches({
          select: (matches) =>
            matches.reduce((acc, m) => {
              acc[m.id] = m.pathname
              return acc
            }, existingAccumulator),
        })
        useMatches({
          select: (matches) =>
            matches.reduce((acc, m) => [...acc, m.id], [] as Array<string>).length,
        })
      `,
    },
    {
      name: 'new Object with existing reference and Object.assign on non-fresh target are allowed',
      code: `
        import { useMatches, useSearch } from '@tanstack/react-router'
        useMatches({ select: (m) => new Object(m) })
        useSearch({ from: '/', select: (s) => Object.assign(existingTarget, s) })
      `,
    },
    {
      name: 'slice and concat on local const string bindings are allowed',
      code: `
        import { useLocation } from '@tanstack/react-router'
        const prefix = '/users'
        useLocation({
          select: (loc) => {
            const path = loc.pathname
            return path.slice(1)
          },
        })
        useLocation({
          select: () => prefix.concat('/profile'),
        })
      `,
    },
    {
      name: 'TypeScript-asserted structuralSharing key, getter structuralSharing, and shadowed undefined are allowed',
      code: `
        import { useLocation } from '@tanstack/react-router'
        useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          ['structuralSharing' as const]: true,
        })
        useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          get structuralSharing() {
            return true
          },
        })
        function Comp(undefined: any) {
          return useLocation({
            select: (loc) => ({ pathname: loc.pathname }),
            structuralSharing: undefined,
          })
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
      name: 'new Map, Set, Array, and fresh new Object calls',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({ select: (m) => new Map(m.map((x) => [x.id, x])) })
        useMatches({ select: (m) => new Set(m.map((x) => x.id)) })
        useMatches({ select: (m) => new Array(m.length) })
        useMatches({ select: () => new Object() })
        useMatches({ select: () => new Object(null) })
        useMatches({ select: () => new Object(1) })
        useMatches({ select: () => new Object(undefined) })
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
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

    // Same-file function references and helper calls
    {
      name: 'same-file select function declaration, const arrow, and shorthand',
      code: `
        import { useRouterState, useMatches } from '@tanstack/react-router'
        function selectSummary(state: any) {
          return { pathname: state.location.pathname }
        }
        const selectIds = (matches: any) => matches.map((m: any) => m.id)
        const select = function (state: any) {
          return [state.location.pathname]
        }
        useRouterState({ select: selectSummary })
        useMatches({ select: selectIds })
        useRouterState({ select })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },
    {
      name: 'select calling same-file helper function returning fresh object (single and multi-hop)',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function toReactRouterLocation(loc: any) {
          return {
            pathname: loc.pathname,
            search: loc.searchStr,
            hash: loc.hash,
          }
        }
        const wrapLocation = (state: any) => toReactRouterLocation(state.location)
        useRouterState({
          select: (state) => {
            const effective = state.resolvedLocation ?? state.location
            return toReactRouterLocation(effective)
          },
        })
        useRouterState({
          select: (state) => wrapLocation(state),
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
      name: 'select calling overloaded TypeScript helper function',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function toLocation(loc: { pathname: string }): { pathname: string }
        function toLocation(loc: undefined): undefined
        function toLocation(loc: { pathname: string } | undefined) {
          if (!loc) return undefined
          return { pathname: loc.pathname }
        }
        useRouterState({
          select: (state) => toLocation(state.location),
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useRouterState' },
        },
      ],
    },

    // Route.use* and getRouteApi(...).use* invalid cases
    {
      name: 'all 5 route-bound selector hooks via createFileRoute and getRouteApi',
      code: `
        import { createFileRoute, getRouteApi } from '@tanstack/react-router'
        export const Route = createFileRoute('/users/$userId')({
          component: UserPage,
        })
        const routeApi = getRouteApi('/users/$userId')
        function UserPage() {
          Route.useMatch({ select: (m) => ({ id: m.id }) })
          Route.useSearch({ select: (s) => ({ page: s.page }) })
          Route.useParams({ select: (p) => ({ userId: p.userId }) })
          Route.useLoaderDeps({ select: (d) => ({ tab: d.tab }) })
          Route.useLoaderData({ select: (d) => ({ items: d.items }) })
          routeApi.useLoaderData({ select: (d) => d.items.map((x: any) => x.id) })
        }
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useParams' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderDeps' },
        },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
      ],
    },
    {
      name: 'route-bound hooks via createRoute, createRootRoute, createRootRouteWithContext, createLazyFileRoute, and direct getRouteApi chain',
      code: `
        import {
          createLazyFileRoute,
          createRootRoute,
          createRootRouteWithContext,
          createRoute,
          getRouteApi,
        } from '@tanstack/react-router'
        const rootRoute = createRootRoute({})
        const ctxRootRoute = createRootRouteWithContext<{ auth: boolean }>()({})
        const childRoute = createRoute({ getParentRoute: () => rootRoute, path: '/a' })
        const lazyRoute = createLazyFileRoute('/lazy')({})
        function Comp() {
          rootRoute.useMatch({ select: (m) => ({ id: m.id }) })
          ctxRootRoute.useLoaderData({ select: (d) => ({ d }) })
          childRoute.useParams({ select: (p) => ({ ...p }) })
          lazyRoute.useSearch({ select: (s) => ({ q: s.q }) })
          getRouteApi('/direct').useLoaderData({ select: (d) => ({ d }) })
        }
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatch' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
        { messageId: 'requireStructuralSharing', data: { hook: 'useParams' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useSearch' } },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
      ],
    },
    {
      name: 'component declared before export const Route = createFileRoute(...) and namespace factory import',
      code: `
        import * as Router from '@tanstack/react-router'
        function Page() {
          return Route.useLoaderData({ select: (d) => ({ items: d.items }) })
        }
        export const Route = Router.createFileRoute('/items')({
          component: Page,
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLoaderData' },
        },
      ],
    },

    // .reduce() and .reduceRight() with fresh initial values
    {
      name: 'reduce and reduceRight with fresh object, array, Map, and Set initial values',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({
          select: (matches) =>
            matches.reduce<Record<string, string>>((acc, m) => {
              acc[m.id] = m.pathname
              return acc
            }, {}),
        })
        useMatches({
          select: (matches) =>
            matches.reduce((acc, m) => {
              acc[m.id] = m.pathname
              return acc
            }, {} as Record<string, string>),
        })
        useMatches({
          select: (matches) =>
            matches.reduceRight((acc, m) => [...acc, m.id], []),
        })
        useMatches({
          select: (matches) =>
            matches.reduce((acc, m) => acc.set(m.id, m), new Map()),
        })
        useMatches({
          select: (matches) =>
            matches.reduce((acc, m) => acc.add(m.id), new Set()),
        })
      `,
      errors: [
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
        { messageId: 'requireStructuralSharing', data: { hook: 'useMatches' } },
      ],
    },
    {
      name: 'shadowed block-scoped const bindings tracked by variable identity',
      code: `
        import { useLocation } from '@tanstack/react-router'
        useLocation({
          select: (loc) => {
            const x = loc.pathname
            const first = x
            {
              const x = { pathname: loc.pathname }
              const second = x
              return loc.hash ? first : second
            }
          },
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
      name: 'computed TypeScript-asserted select key and structuralSharing getter returning undefined',
      code: `
        import { useLocation } from '@tanstack/react-router'
        useLocation({
          ['select' as const]: (loc) => ({ pathname: loc.pathname }),
        })
        useLocation({
          select: (loc) => ({ pathname: loc.pathname }),
          get structuralSharing() {
            return undefined
          },
        })
      `,
      errors: [
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
        {
          messageId: 'requireStructuralSharing',
          data: { hook: 'useLocation' },
        },
      ],
    },
  ],
})
