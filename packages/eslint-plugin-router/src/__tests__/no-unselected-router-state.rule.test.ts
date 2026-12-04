import { RuleTester } from '@typescript-eslint/rule-tester'

import {
  name,
  rule,
} from '../rules/no-unselected-router-state/no-unselected-router-state.rule'

const ruleTester = new RuleTester()

ruleTester.run(name, rule, {
  valid: [
    // All four hooks with a select function
    {
      name: 'useRouterState with arrow select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const pathname = useRouterState({ select: (s) => s.location.pathname })
      `,
    },
    {
      name: 'useMatches with arrow select',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const count = useMatches({ select: (matches) => matches.length })
      `,
    },
    {
      name: 'useChildMatches with arrow select',
      code: `
        import { useChildMatches } from '@tanstack/react-router'
        const hasChildren = useChildMatches({ select: (matches) => matches.length > 0 })
      `,
    },
    {
      name: 'useParentMatches with arrow select',
      code: `
        import { useParentMatches } from '@tanstack/react-router'
        const firstId = useParentMatches({ select: (matches) => matches[0]?.id })
      `,
    },

    // Different ways of specifying select property
    {
      name: 'method shorthand select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const status = useRouterState({
          select(state) {
            return state.status
          },
        })
      `,
    },
    {
      name: 'property shorthand select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const select = (state: any) => state.status
        const status = useRouterState({ select })
      `,
    },
    {
      name: 'string literal select key',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const len = useMatches({ 'select': (m) => m.length })
      `,
    },
    {
      name: 'computed string literal select key',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const len = useMatches({ ['select']: (m) => m.length })
      `,
    },

    // Dynamic options and spreads (no false positives)
    {
      name: 'dynamic options identifier',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function useCustom(opts: any) {
          return useRouterState(opts)
        }
      `,
    },
    {
      name: 'options from function call',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const matches = useMatches(getOptions())
      `,
    },
    {
      name: 'spread argument to hook',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function wrapper(...args: Array<any>) {
          return useRouterState(...args)
        }
      `,
    },
    {
      name: 'options object containing spread',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ ...opts })
      `,
    },
    {
      name: 'options object with spread after select: undefined',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ select: undefined, ...opts })
      `,
    },
    {
      name: 'options object with dynamic computed key',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ [key]: fn })
      `,
    },

    // Other @tanstack/react-router hooks not targeted by this rule
    {
      name: 'other @tanstack/react-router hooks without select',
      code: `
        import {
          useLocation,
          useRouter,
          useNavigate,
          useMatch,
          useParams,
          useSearch,
          useLoaderData,
        } from '@tanstack/react-router'
        useLocation()
        useRouter()
        useNavigate()
        useMatch({ from: '/' })
        useParams({ from: '/' })
        useSearch({ from: '/' })
        useLoaderData({ from: '/' })
      `,
    },

    // Non-React TanStack Router packages should be ignored
    {
      name: '@tanstack/solid-router named import ignored',
      code: `
        import { useRouterState, useMatches, useChildMatches, useParentMatches } from '@tanstack/solid-router'
        useRouterState()
        useMatches()
        useChildMatches()
        useParentMatches()
      `,
    },
    {
      name: '@tanstack/vue-router named import ignored',
      code: `
        import { useRouterState, useMatches } from '@tanstack/vue-router'
        useRouterState()
        useMatches()
      `,
    },
    {
      name: '@tanstack/solid-router aliased and namespace imports ignored',
      code: `
        import { useMatches as solidMatches } from '@tanstack/solid-router'
        import * as SolidRouter from '@tanstack/solid-router'
        solidMatches()
        SolidRouter.useRouterState()
      `,
    },

    // Non-TanStack Router imports and local declarations
    {
      name: 'unrelated package import ignored',
      code: `
        import { useMatches, useRouterState } from 'other-router'
        useMatches()
        useRouterState()
      `,
    },
    {
      name: 'local function declaration ignored',
      code: `
        function useMatches() {
          return []
        }
        useMatches()
      `,
    },

    // Lexical shadowing
    {
      name: 'parameter shadows named import',
      code: `
        import { useMatches } from '@tanstack/react-router'
        function Comp(useMatches: () => Array<string>) {
          return useMatches()
        }
      `,
    },
    {
      name: 'local const shadows named import',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function Comp() {
          const useRouterState = () => ({ status: 'idle' })
          return useRouterState()
        }
      `,
    },
    {
      name: 'local const shadows aliased import',
      code: `
        import { useMatches as getMatches } from '@tanstack/react-router'
        function Comp() {
          const getMatches = () => []
          return getMatches()
        }
      `,
    },
    {
      name: 'parameter shadows namespace import',
      code: `
        import * as Router from '@tanstack/react-router'
        function Comp(Router: { useMatches: () => Array<string> }) {
          return Router.useMatches()
        }
      `,
    },
    {
      name: 'type-only import ignored',
      code: `
        import type { useMatches } from '@tanstack/react-router'
        useMatches()
      `,
    },
    {
      name: 'select getter returning function and method shorthand are valid',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({
          get select() {
            return (m: Array<unknown>) => m.length
          },
        })
        useMatches({
          select(m) {
            return m.length
          },
        })
      `,
    },
    {
      name: 'locally shadowed undefined is not treated as missing select or options',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function Comp(undefined: any) {
          useRouterState(undefined)
          useRouterState({ select: undefined })
        }
      `,
    },
    {
      name: 'computed TypeScript-asserted select key is recognized',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        useRouterState({ ['select' as const]: (s) => s.status })
      `,
    },
  ],

  invalid: [
    // Missing arguments for all four hooks
    {
      name: 'useRouterState called without arguments',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useMatches called without arguments',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const matches = useMatches()
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'useChildMatches called without arguments',
      code: `
        import { useChildMatches } from '@tanstack/react-router'
        const matches = useChildMatches()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useChildMatches' } },
      ],
    },
    {
      name: 'useParentMatches called without arguments',
      code: `
        import { useParentMatches } from '@tanstack/react-router'
        const matches = useParentMatches()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useParentMatches' } },
      ],
    },

    // Explicit undefined / empty options / missing select property
    {
      name: 'useRouterState called with undefined',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState(undefined)
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useMatches called with void 0',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const matches = useMatches(void 0)
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'useRouterState called with empty object',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({})
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useRouterState called with other options but no select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ router, structuralSharing: true })
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useRouterState called with select: undefined',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ select: undefined })
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useRouterState with select: undefined after spread',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        const state = useRouterState({ ...opts, select: undefined })
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'useMatches with type-asserted empty options object',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const matches = useMatches({} as any)
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },

    // Aliased imports
    {
      name: 'aliased named import flagged with original hook name',
      code: `
        import { useMatches as useMatchesTanStackRouter } from '@tanstack/react-router'
        const matches = useMatchesTanStackRouter()
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'aliased useRouterState with empty options',
      code: `
        import { useRouterState as useStateFromRouter } from '@tanstack/react-router'
        const state = useStateFromRouter({})
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },

    // Namespace imports
    {
      name: 'namespace import member call',
      code: `
        import * as Router from '@tanstack/react-router'
        const matches = Router.useMatches()
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'namespace import computed member call',
      code: `
        import * as Router from '@tanstack/react-router'
        const state = Router['useRouterState']({})
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
      ],
    },
    {
      name: 'namespace import optional chaining call',
      code: `
        import * as Router from '@tanstack/react-router'
        const matches = Router?.useChildMatches()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useChildMatches' } },
      ],
    },

    // Scoping edge cases
    {
      name: 'shadowed in inner block but unshadowed in outer block',
      code: `
        import { useMatches } from '@tanstack/react-router'
        function Comp() {
          {
            const useMatches = () => []
            useMatches()
          }
          return useMatches()
        }
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'local type declaration does not shadow imported value',
      code: `
        import { useMatches } from '@tanstack/react-router'
        function Comp() {
          type useMatches = string
          return useMatches()
        }
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'select getter returning undefined or setter-only property is flagged',
      code: `
        import { useMatches } from '@tanstack/react-router'
        useMatches({
          get select() {
            return undefined
          },
        })
        useMatches({
          set select(_v) {},
        })
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useMatches' } },
        { messageId: 'missingSelect', data: { hook: 'useMatches' } },
      ],
    },
    {
      name: 'namespace import with TypeScript-asserted computed member key',
      code: `
        import * as Router from '@tanstack/react-router'
        Router['useMatches' as const]()
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'default parameter call resolves to import even when function body shadows name',
      code: `
        import { useMatches } from '@tanstack/react-router'
        function Comp(matches = useMatches()) {
          const useMatches = () => []
          return [matches, useMatches()]
        }
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
  ],
})
