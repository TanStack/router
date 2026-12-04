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
  const key = prop.computed ? unwrapExpression(prop.key) : prop.key
  if (key.type === AST_NODE_TYPES.Literal && typeof key.value === 'string') {
    return key.value
  }
  if (
    key.type === AST_NODE_TYPES.TemplateLiteral &&
    key.expressions.length === 0
  ) {
    return key.quasis[0]?.value.cooked ?? null
  }
  return null
}

export function getMemberPropertyName(
  member: TSESTree.MemberExpression,
): string | null {
  if (!member.computed && member.property.type === AST_NODE_TYPES.Identifier) {
    return member.property.name
  }
  if (!member.computed) {
    return null
  }
  const property = unwrapExpression(member.property)
  if (
    property.type === AST_NODE_TYPES.Literal &&
    typeof property.value === 'string'
  ) {
    return property.value
  }
  if (
    property.type === AST_NODE_TYPES.TemplateLiteral &&
    property.expressions.length === 0
  ) {
    return property.quasis[0]?.value.cooked ?? null
  }
  return null
}

export function resolveIdentifierVariable(
  node: TSESTree.Identifier,
  sourceCode: Readonly<TSESLint.SourceCode>,
): TSESLint.Scope.Variable | null {
  const scope = sourceCode.getScope(node)
  let current: TSESLint.Scope.Scope | null = scope
  while (current !== null) {
    const ref = current.references.find((r) => r.identifier === node)
    if (ref !== undefined) {
      return ref.resolved
    }
    current = current.upper
  }
  return findVariable(scope, node.name)
}

export function isUndefinedExpression(
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
): boolean {
  const unwrapped = unwrapExpression(node)
  if (
    unwrapped.type === AST_NODE_TYPES.Identifier &&
    unwrapped.name === 'undefined'
  ) {
    const variable = resolveIdentifierVariable(unwrapped, sourceCode)
    return variable === null || variable.defs.length === 0
  }
  return (
    unwrapped.type === AST_NODE_TYPES.UnaryExpression &&
    unwrapped.operator === 'void'
  )
}

export function collectReturnExpressions(
  statement: TSESTree.Statement | null | undefined,
  results: Array<TSESTree.Expression | null>,
): void {
  if (statement === null || statement === undefined) {
    return
  }

  switch (statement.type) {
    case AST_NODE_TYPES.ReturnStatement:
      results.push(statement.argument)
      return
    case AST_NODE_TYPES.BlockStatement:
      for (const child of statement.body) {
        collectReturnExpressions(child, results)
      }
      return
    case AST_NODE_TYPES.IfStatement:
      collectReturnExpressions(statement.consequent, results)
      collectReturnExpressions(statement.alternate, results)
      return
    case AST_NODE_TYPES.SwitchStatement:
      for (const switchCase of statement.cases) {
        for (const child of switchCase.consequent) {
          collectReturnExpressions(child, results)
        }
      }
      return
    case AST_NODE_TYPES.TryStatement:
      collectReturnExpressions(statement.block, results)
      collectReturnExpressions(statement.handler?.body, results)
      collectReturnExpressions(statement.finalizer, results)
      return
    case AST_NODE_TYPES.ForStatement:
    case AST_NODE_TYPES.ForInStatement:
    case AST_NODE_TYPES.ForOfStatement:
    case AST_NODE_TYPES.WhileStatement:
    case AST_NODE_TYPES.DoWhileStatement:
    case AST_NODE_TYPES.LabeledStatement:
    case AST_NODE_TYPES.WithStatement:
      collectReturnExpressions(statement.body, results)
      return
    default:
      return
  }
}

export function getterAlwaysReturnsUndefined(
  prop: TSESTree.Property,
  sourceCode: Readonly<TSESLint.SourceCode>,
): boolean {
  if (prop.value.type !== AST_NODE_TYPES.FunctionExpression) {
    return false
  }
  const returns: Array<TSESTree.Expression | null> = []
  collectReturnExpressions(prop.value.body, returns)
  return returns.every(
    (expr) => expr === null || isUndefinedExpression(expr, sourceCode),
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
