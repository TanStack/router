import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getDocsUrl } from '../../utils/get-docs-url'
import { detectTanstackRouterImports } from '../../utils/detect-router-imports'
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
const checkedPropertiesSet = new Set<unknown>(checkedProperties)

function isCreateRouteFunction(node: any): node is CreateRouteFunction {
  return createRouteFunctionSet.has(node)
}

// Moving a property across these could change which duplicate key wins
function isOrderBarrier(node: TSESTree.ObjectLiteralElement): boolean {
  return (
    node.type === AST_NODE_TYPES.SpreadElement ||
    node.computed ||
    (node.key.type === AST_NODE_TYPES.Literal &&
      checkedPropertiesSet.has(node.key.value))
  )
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

        const properties = allProperties.map((property) => ({
          name:
            property.type === AST_NODE_TYPES.Property &&
            !property.computed &&
            property.key.type === AST_NODE_TYPES.Identifier
              ? property.key.name
              : '',
          property,
        }))

        const sortedProperties = sortDataByOrder(properties, sortRules, 'name')
        if (sortedProperties === null) {
          return
        }

        const crossesBarrier = sortedProperties.some((entry, newIndex) => {
          const oldIndex = properties.indexOf(entry)
          return allProperties
            .slice(
              Math.min(oldIndex, newIndex) + 1,
              Math.max(oldIndex, newIndex),
            )
            .some(isOrderBarrier)
        })

        context.report({
          node: argument,
          data: { function: node.callee.name },
          messageId: 'invalidOrder',
          fix(fixer) {
            if (crossesBarrier) {
              return null
            }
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
