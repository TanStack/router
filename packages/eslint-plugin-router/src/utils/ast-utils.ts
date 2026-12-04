import { AST_NODE_TYPES } from '@typescript-eslint/utils'
import type { TSESLint, TSESTree } from '@typescript-eslint/utils'

export function unwrapExpression(node: TSESTree.Node): TSESTree.Node {
  let current = node
  while (
    current.type === AST_NODE_TYPES.TSAsExpression ||
    current.type === AST_NODE_TYPES.TSSatisfiesExpression ||
    current.type === AST_NODE_TYPES.TSTypeAssertion ||
    current.type === AST_NODE_TYPES.TSNonNullExpression ||
    current.type === AST_NODE_TYPES.ChainExpression
  ) {
    current = current.expression
  }
  return current
}

export function getPropertyKeyName(prop: TSESTree.Property): string | null {
  if (!prop.computed && prop.key.type === AST_NODE_TYPES.Identifier) {
    return prop.key.name
  }
  if (
    prop.key.type === AST_NODE_TYPES.Literal &&
    typeof prop.key.value === 'string'
  ) {
    return prop.key.value
  }
  if (
    prop.key.type === AST_NODE_TYPES.TemplateLiteral &&
    prop.key.expressions.length === 0
  ) {
    return prop.key.quasis[0]?.value.cooked ?? null
  }
  return null
}

export function getMemberPropertyName(
  member: TSESTree.MemberExpression,
): string | null {
  if (!member.computed && member.property.type === AST_NODE_TYPES.Identifier) {
    return member.property.name
  }
  if (
    member.computed &&
    member.property.type === AST_NODE_TYPES.Literal &&
    typeof member.property.value === 'string'
  ) {
    return member.property.value
  }
  if (
    member.computed &&
    member.property.type === AST_NODE_TYPES.TemplateLiteral &&
    member.property.expressions.length === 0
  ) {
    return member.property.quasis[0]?.value.cooked ?? null
  }
  return null
}

export function isUndefinedExpression(node: TSESTree.Node): boolean {
  const unwrapped = unwrapExpression(node)
  return (
    (unwrapped.type === AST_NODE_TYPES.Identifier &&
      unwrapped.name === 'undefined') ||
    (unwrapped.type === AST_NODE_TYPES.UnaryExpression &&
      unwrapped.operator === 'void')
  )
}

export function findVariable(
  scope: TSESLint.Scope.Scope,
  name: string,
): TSESLint.Scope.Variable | null {
  let current: TSESLint.Scope.Scope | null = scope
  while (current !== null) {
    const variable = current.set.get(name)
    if (
      variable !== undefined &&
      (!('isValueVariable' in variable) ||
        (variable as { isValueVariable?: boolean }).isValueVariable !== false)
    ) {
      return variable
    }
    current = current.upper
  }
  return null
}
