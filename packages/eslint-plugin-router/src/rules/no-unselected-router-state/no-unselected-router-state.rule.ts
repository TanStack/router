import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getDocsUrl } from '../../utils/get-docs-url'
import { detectTanstackRouterImports } from '../../utils/detect-router-imports'
import {
  getPropertyKeyName,
  getterAlwaysReturnsUndefined,
  isUndefinedExpression,
  unwrapExpression,
} from '../../utils/ast-utils'
import { REACT_ROUTER_PACKAGE, stateHooksRequiringSelect } from './constants'
import type { ExtraRuleDocs } from '../../types'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const stateHooksSet = new Set<string>(stateHooksRequiringSelect)

export const name = 'no-unselected-router-state'

export const rule = createRule({
  name,
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Require a `select` option when calling React TanStack Router state hooks (`useRouterState`, `useMatches`, `useChildMatches`, `useParentMatches`) to avoid unnecessary re-renders',
      recommended: 'warn',
    },
    messages: {
      missingSelect:
        'Calling `{{hook}}` without a `select` option causes unnecessary React re-renders on router state updates. Pass a `select` function to subscribe only to the values this component needs.',
    },
    schema: [],
  },
  defaultOptions: [],

  create: detectTanstackRouterImports((context, _, helpers) => {
    return {
      CallExpression(node) {
        const resolved = helpers.resolveTanstackRouterImport(
          node.callee,
          REACT_ROUTER_PACKAGE,
        )
        if (resolved === null || !stateHooksSet.has(resolved.importedName)) {
          return
        }

        const firstArg = node.arguments[0]

        if (firstArg === undefined) {
          context.report({
            node,
            messageId: 'missingSelect',
            data: { hook: resolved.importedName },
          })
          return
        }

        if (firstArg.type === AST_NODE_TYPES.SpreadElement) {
          return
        }

        if (isUndefinedExpression(firstArg, context.sourceCode)) {
          context.report({
            node,
            messageId: 'missingSelect',
            data: { hook: resolved.importedName },
          })
          return
        }

        const optionsArg = unwrapExpression(firstArg)
        if (optionsArg.type !== AST_NODE_TYPES.ObjectExpression) {
          return
        }

        let hasSelect = false
        for (const prop of optionsArg.properties) {
          if (prop.type === AST_NODE_TYPES.SpreadElement) {
            hasSelect = true
            continue
          }

          const keyName = getPropertyKeyName(prop)
          if (keyName === null) {
            if (prop.computed) {
              hasSelect = true
            }
            continue
          }

          if (keyName === 'select') {
            if (prop.kind === 'init') {
              hasSelect = !isUndefinedExpression(prop.value, context.sourceCode)
            } else if (prop.kind === 'get') {
              hasSelect = !getterAlwaysReturnsUndefined(
                prop,
                context.sourceCode,
              )
            }
          }
        }

        if (!hasSelect) {
          context.report({
            node,
            messageId: 'missingSelect',
            data: { hook: resolved.importedName },
          })
        }
      },
    }
  }),
})
