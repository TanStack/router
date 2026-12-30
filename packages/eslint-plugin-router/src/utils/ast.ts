import { AST_NODE_TYPES } from '@typescript-eslint/utils'
import type { TSESTree } from '@typescript-eslint/utils'

export function unwrap(node: TSESTree.Node): TSESTree.Node {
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

export function getStaticName(
  node: TSESTree.Node,
  computed: boolean,
): string | null {
  if (!computed && node.type === AST_NODE_TYPES.Identifier) {
    return node.name
  }
  const key = unwrap(node)
  return key.type === AST_NODE_TYPES.Literal && typeof key.value === 'string'
    ? key.value
    : null
}

export function isUndefined(node: TSESTree.Node): boolean {
  const expression = unwrap(node)
  return (
    (expression.type === AST_NODE_TYPES.Identifier &&
      expression.name === 'undefined') ||
    (expression.type === AST_NODE_TYPES.UnaryExpression &&
      expression.operator === 'void')
  )
}
