import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getDocsUrl } from '../../utils/get-docs-url'
import { detectTanstackRouterImports } from '../../utils/detect-router-imports'
import { getPropertyKeyName } from '../../utils/ast-utils'
import { sortDataByOrder } from './create-route-property-order.utils'
import {
  checkedProperties,
  createRouteFunctions,
  createRouteFunctionsIndirect,
  sortRules,
} from './constants'
import type { TSESTree } from '@typescript-eslint/utils'
import type { CreateRouteFunction } from './constants'
import type { ExtraRuleDocs } from '../../types'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const createRouteFunctionSet = new Set(createRouteFunctions)
const checkedPropertiesSet = new Set<string>(checkedProperties)

function isCreateRouteFunction(node: any): node is CreateRouteFunction {
  return createRouteFunctionSet.has(node)
}

function isOrderBarrier(node: TSESTree.ObjectLiteralElement): boolean {
  if (node.type === AST_NODE_TYPES.SpreadElement) {
    return true
  }
  if (node.computed) {
    return true
  }
  if (node.key.type !== AST_NODE_TYPES.Identifier) {
    const keyName = getPropertyKeyName(node)
    return keyName === null || checkedPropertiesSet.has(keyName)
  }
  return false
}

export const name = 'create-route-property-order'

export const rule = createRule({
  name,
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ensure correct order of inference sensitive properties for createRoute functions',
      recommended: 'error',
    },
    messages: {
      invalidOrder: 'Invalid order of properties for `{{function}}`.',
    },
    schema: [],
    hasSuggestions: true,
    fixable: 'code',
  },
  defaultOptions: [],

  create: detectTanstackRouterImports((context) => {
    return {
      CallExpression(node) {
        if (node.callee.type !== AST_NODE_TYPES.Identifier) {
          return
        }
        const createRouteFunction = node.callee.name
        if (!isCreateRouteFunction(createRouteFunction)) {
          return
        }
        let args = node.arguments
        if (createRouteFunctionsIndirect.includes(createRouteFunction as any)) {
          if (node.parent.type === AST_NODE_TYPES.CallExpression) {
            args = node.parent.arguments
          } else {
            return
          }
        }

        const argument = args[0]
        if (argument === undefined || argument.type !== 'ObjectExpression') {
          return
        }

        const allProperties = argument.properties
        // no need to sort if there is at max 1 property
        if (allProperties.length < 2) {
          return
        }

        const properties = allProperties.map((p) => {
          if (
            p.type === AST_NODE_TYPES.Property &&
            !p.computed &&
            p.key.type === AST_NODE_TYPES.Identifier
          ) {
            return { name: p.key.name, property: p }
          }
          return { name: '', property: p }
        })

        const sortedProperties = sortDataByOrder(properties, sortRules, 'name')
        if (sortedProperties === null) {
          return
        }

        const crossesBarrier = sortedProperties.some((entry, newIndex) => {
          const oldIndex = properties.indexOf(entry)
          if (oldIndex === newIndex) {
            return false
          }
          const start = Math.min(oldIndex, newIndex)
          const end = Math.max(oldIndex, newIndex)
          for (let i = start + 1; i < end; i++) {
            if (isOrderBarrier(allProperties[i]!)) {
              return true
            }
          }
          return false
        })

        context.report({
          node: argument,
          data: { function: node.callee.name },
          messageId: 'invalidOrder',
          fix: crossesBarrier
            ? undefined
            : (fixer) => {
                const sourceCode = context.sourceCode

                const text = sortedProperties.reduce(
                  (sourceText, specifier, index) => {
                    let text = ''
                    if (index < allProperties.length - 1) {
                      text = sourceCode
                        .getText()
                        .slice(
                          allProperties[index]!.range[1],
                          allProperties[index + 1]!.range[0],
                        )
                    }
                    return (
                      sourceText + sourceCode.getText(specifier.property) + text
                    )
                  },
                  '',
                )
                return fixer.replaceTextRange(
                  [allProperties[0]!.range[0], allProperties.at(-1)!.range[1]],
                  text,
                )
              },
        })
      },
    }
  }),
})
