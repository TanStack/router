import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getDocsUrl } from '../../utils/get-docs-url'
import type { TSESTree } from '@typescript-eslint/utils'
import type { ExtraRuleDocs } from '../../types'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const stateHooks = new Set([
  'useRouterState',
  'useMatches',
  'useChildMatches',
  'useParentMatches',
])

function isStateHook(name: string | null): name is string {
  return name !== null && stateHooks.has(name)
}

function unwrap(node: TSESTree.Node): TSESTree.Node {
  let current = node
  while (
    current.type === AST_NODE_TYPES.TSAsExpression ||
    current.type === AST_NODE_TYPES.TSSatisfiesExpression ||
    current.type === AST_NODE_TYPES.TSNonNullExpression ||
    current.type === AST_NODE_TYPES.TSTypeAssertion
  ) {
    current = current.expression
  }
  return current
}

function getStaticName(node: TSESTree.Node, computed: boolean): string | null {
  if (!computed && node.type === AST_NODE_TYPES.Identifier) {
    return node.name
  }
  const key = unwrap(node)
  return key.type === AST_NODE_TYPES.Literal && typeof key.value === 'string'
    ? key.value
    : null
}

function isUndefined(node: TSESTree.Node): boolean {
  const expression = unwrap(node)
  return (
    (expression.type === AST_NODE_TYPES.Identifier &&
      expression.name === 'undefined') ||
    (expression.type === AST_NODE_TYPES.UnaryExpression &&
      expression.operator === 'void')
  )
}

function hasSelect(
  argument: TSESTree.CallExpressionArgument | undefined,
): boolean {
  if (argument === undefined || isUndefined(argument)) {
    return false
  }
  const options = unwrap(argument)
  if (options.type !== AST_NODE_TYPES.ObjectExpression) {
    return true
  }
  // Spreads and dynamic keys may provide `select`; later entries win.
  let result = false
  for (const prop of options.properties) {
    if (prop.type === AST_NODE_TYPES.SpreadElement) {
      result = true
      continue
    }
    const key = getStaticName(prop.key, prop.computed)
    if (key === null && prop.computed) {
      result = true
    } else if (key === 'select' && prop.kind !== 'set') {
      result = prop.kind === 'get' || !isUndefined(prop.value)
    }
  }
  return result
}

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

  create(context) {
    function getReferences(specifier: TSESTree.ImportClause) {
      return (
        context.sourceCode.getDeclaredVariables(specifier)[0]?.references ?? []
      )
    }

    function checkCall(callee: TSESTree.Node, hook: string) {
      const call = callee.parent
      if (
        call?.type === AST_NODE_TYPES.CallExpression &&
        call.callee === callee &&
        !hasSelect(call.arguments[0])
      ) {
        context.report({
          node: call,
          messageId: 'missingSelect',
          data: { hook },
        })
      }
    }

    // Walk the resolved references of each import, so files without
    // `@tanstack/react-router` imports do no work and shadowing is handled by
    // ESLint's scope analysis.
    return {
      ImportDeclaration(node) {
        if (
          node.source.value !== '@tanstack/react-router' ||
          node.importKind === 'type'
        ) {
          return
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === AST_NODE_TYPES.ImportSpecifier) {
            const hook = getStaticName(specifier.imported, false)
            if (specifier.importKind !== 'type' && isStateHook(hook)) {
              for (const { identifier } of getReferences(specifier)) {
                checkCall(identifier, hook)
              }
            }
          } else if (
            specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier
          ) {
            for (const { identifier } of getReferences(specifier)) {
              const member = identifier.parent
              if (
                member.type === AST_NODE_TYPES.MemberExpression &&
                member.object === identifier
              ) {
                const hook = getStaticName(member.property, member.computed)
                if (isStateHook(hook)) {
                  checkCall(member, hook)
                }
              }
            }
          }
        }
      },
    }
  },
})
