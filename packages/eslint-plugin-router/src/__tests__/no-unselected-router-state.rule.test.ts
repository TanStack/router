import { RuleTester } from '@typescript-eslint/rule-tester'

import {
  name,
  rule,
} from '../rules/no-unselected-router-state/no-unselected-router-state.rule'

const ruleTester = new RuleTester()

ruleTester.run(name, rule, {
  valid: [
    {
      name: 'all hooks with select',
      code: `
        import {
          useChildMatches,
          useMatches,
          useParentMatches,
          useRouterState,
        } from '@tanstack/react-router'
        useRouterState({ select: (s) => s.location.pathname })
        useMatches({ select: (matches) => matches.length })
        useChildMatches({ select: (matches) => matches.length > 0 })
        useParentMatches({ select: (matches) => matches[0]?.id })
      `,
    },
    {
      name: 'method, shorthand, getter and quoted select',
      code: `
        import { useMatches } from '@tanstack/react-router'
        const select = (m: Array<unknown>) => m.length
        useMatches({
          select(m) {
            return m.length
          },
        })
        useMatches({ select })
        useMatches({
          get select() {
            return select
          },
        })
        useMatches({ 'select': select })
        useMatches({ ['select']: select })
      `,
    },
    {
      name: 'options that may contain select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        function useCustom(opts: any, ...args: Array<any>) {
          useRouterState(opts)
          useRouterState(getOptions())
          useRouterState(...args)
          useRouterState({ ...opts })
          useRouterState({ select: undefined, ...opts })
          useRouterState({ [key]: fn })
        }
      `,
    },
    {
      name: 'other @tanstack/react-router hooks without select',
      code: `
        import { useLocation, useMatch, useRouter } from '@tanstack/react-router'
        useLocation()
        useRouter()
        useMatch({ from: '/' })
      `,
    },
    {
      name: 'non-React TanStack Router packages and other modules are ignored',
      code: `
        import { useMatches as solidMatches } from '@tanstack/solid-router'
        import * as SolidRouter from '@tanstack/solid-router'
        import { useRouterState } from '@tanstack/vue-router'
        import { useParentMatches } from 'other-router'
        solidMatches()
        SolidRouter.useRouterState()
        useRouterState()
        useParentMatches()
      `,
    },
    {
      name: 'type-only imports are ignored',
      code: `
        import type { useMatches } from '@tanstack/react-router'
        import { type useRouterState } from '@tanstack/react-router'
        useMatches()
        useRouterState()
      `,
    },
    {
      name: 'shadowed imports are ignored',
      code: `
        import { useMatches as getMatches, useRouterState } from '@tanstack/react-router'
        import * as Router from '@tanstack/react-router'
        function A(useRouterState: () => unknown) {
          return useRouterState()
        }
        function B() {
          const getMatches = () => []
          return getMatches()
        }
        function C(Router: { useMatches: () => Array<string> }) {
          return Router.useMatches()
        }
      `,
    },
  ],

  invalid: [
    {
      name: 'all hooks without arguments',
      code: `
        import {
          useChildMatches,
          useMatches,
          useParentMatches,
          useRouterState,
        } from '@tanstack/react-router'
        useRouterState()
        useMatches()
        useChildMatches()
        useParentMatches()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
        { messageId: 'missingSelect', data: { hook: 'useMatches' } },
        { messageId: 'missingSelect', data: { hook: 'useChildMatches' } },
        { messageId: 'missingSelect', data: { hook: 'useParentMatches' } },
      ],
    },
    {
      name: 'options without a usable select',
      code: `
        import { useRouterState } from '@tanstack/react-router'
        useRouterState(undefined)
        useRouterState(void 0)
        useRouterState({})
        useRouterState({} as any)
        useRouterState({ structuralSharing: true })
        useRouterState({ select: undefined })
        useRouterState({ ...opts, select: undefined })
        useRouterState({ set select(_v) {} })
      `,
      errors: Array.from({ length: 8 }, () => ({
        messageId: 'missingSelect' as const,
        data: { hook: 'useRouterState' },
      })),
    },
    {
      name: 'aliased import reports the imported hook name',
      code: `
        import { useMatches as useRouteMatches } from '@tanstack/react-router'
        useRouteMatches()
      `,
      errors: [{ messageId: 'missingSelect', data: { hook: 'useMatches' } }],
    },
    {
      name: 'namespace import member calls',
      code: `
        import * as Router from '@tanstack/react-router'
        Router.useMatches()
        Router['useRouterState']({})
        Router?.useChildMatches()
        Router['useParentMatches' as const]()
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useMatches' } },
        { messageId: 'missingSelect', data: { hook: 'useRouterState' } },
        { messageId: 'missingSelect', data: { hook: 'useChildMatches' } },
        { messageId: 'missingSelect', data: { hook: 'useParentMatches' } },
      ],
    },
    {
      name: 'only the unshadowed call is reported',
      code: `
        import { useMatches } from '@tanstack/react-router'
        function A(matches = useMatches()) {
          const useMatches = () => []
          return [matches, useMatches()]
        }
        function B() {
          type useMatches = string
          {
            const useMatches = () => []
            useMatches()
          }
          return useMatches()
        }
      `,
      errors: [
        { messageId: 'missingSelect', data: { hook: 'useMatches' }, line: 3 },
        { messageId: 'missingSelect', data: { hook: 'useMatches' }, line: 13 },
      ],
    },
  ],
})
