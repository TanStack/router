import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getDocsUrl } from '../../utils/get-docs-url'
import { detectTanstackRouterImports } from '../../utils/detect-router-imports'
import {
  findVariable,
  getMemberPropertyName,
  getPropertyKeyName,
  isUndefinedExpression,
  unwrapExpression,
} from '../../utils/ast-utils'
import {
  ARRAY_RETURNING_METHODS,
  FRESH_CONSTRUCTORS,
  KNOWN_STRING_METHODS,
  KNOWN_STRING_PROPERTIES,
  REACT_ROUTER_PACKAGE,
  SLICE_OR_CONCAT_METHODS,
  STATIC_ARRAY_FRESH_METHODS,
  STATIC_OBJECT_FRESH_METHODS,
  selectorHooks,
} from './constants'
import type { TSESLint, TSESTree } from '@typescript-eslint/utils'
import type { ExtraRuleDocs } from '../../types'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const selectorHooksSet = new Set<string>(selectorHooks)

type SelectFunction =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionExpression

function isLikelyStringExpression(node: TSESTree.Node): boolean {
  const unwrapped = unwrapExpression(node)

  if (
    unwrapped.type === AST_NODE_TYPES.Literal &&
    typeof unwrapped.value === 'string'
  ) {
    return true
  }

  if (unwrapped.type === AST_NODE_TYPES.TemplateLiteral) {
    return true
  }

  if (unwrapped.type === AST_NODE_TYPES.MemberExpression) {
    const propName = getMemberPropertyName(unwrapped)
    return propName !== null && KNOWN_STRING_PROPERTIES.has(propName)
  }

  if (unwrapped.type === AST_NODE_TYPES.CallExpression) {
    const callee = unwrapExpression(unwrapped.callee)
    if (callee.type === AST_NODE_TYPES.MemberExpression) {
      const methodName = getMemberPropertyName(callee)
      if (methodName !== null && KNOWN_STRING_METHODS.has(methodName)) {
        return true
      }
      if (methodName !== null && SLICE_OR_CONCAT_METHODS.has(methodName)) {
        return isLikelyStringExpression(callee.object)
      }
    }
    if (callee.type === AST_NODE_TYPES.Identifier && callee.name === 'String') {
      return true
    }
  }

  return false
}

function isFreshReferenceExpression(
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
  selectFn: SelectFunction,
  seenIdentifiers: Set<string>,
): boolean {
  const unwrapped = unwrapExpression(node)

  if (
    unwrapped.type === AST_NODE_TYPES.ObjectExpression ||
    unwrapped.type === AST_NODE_TYPES.ArrayExpression
  ) {
    return true
  }

  if (unwrapped.type === AST_NODE_TYPES.NewExpression) {
    const callee = unwrapExpression(unwrapped.callee)
    return (
      callee.type === AST_NODE_TYPES.Identifier &&
      FRESH_CONSTRUCTORS.has(callee.name)
    )
  }

  if (unwrapped.type === AST_NODE_TYPES.CallExpression) {
    const callee = unwrapExpression(unwrapped.callee)
    if (callee.type === AST_NODE_TYPES.MemberExpression) {
      const methodName = getMemberPropertyName(callee)
      if (methodName === null) {
        return false
      }

      const receiver = unwrapExpression(callee.object)
      if (receiver.type === AST_NODE_TYPES.Identifier) {
        if (
          receiver.name === 'Object' &&
          STATIC_OBJECT_FRESH_METHODS.has(methodName)
        ) {
          return true
        }
        if (
          receiver.name === 'Array' &&
          STATIC_ARRAY_FRESH_METHODS.has(methodName)
        ) {
          return true
        }
      }

      if (ARRAY_RETURNING_METHODS.has(methodName)) {
        return true
      }

      if (SLICE_OR_CONCAT_METHODS.has(methodName)) {
        return !isLikelyStringExpression(callee.object)
      }
    }
    return false
  }

  if (unwrapped.type === AST_NODE_TYPES.ConditionalExpression) {
    return (
      isFreshReferenceExpression(
        unwrapped.consequent,
        sourceCode,
        selectFn,
        seenIdentifiers,
      ) ||
      isFreshReferenceExpression(
        unwrapped.alternate,
        sourceCode,
        selectFn,
        seenIdentifiers,
      )
    )
  }

  if (unwrapped.type === AST_NODE_TYPES.LogicalExpression) {
    if (unwrapped.operator === '&&') {
      return isFreshReferenceExpression(
        unwrapped.right,
        sourceCode,
        selectFn,
        seenIdentifiers,
      )
    }
    return (
      isFreshReferenceExpression(
        unwrapped.left,
        sourceCode,
        selectFn,
        seenIdentifiers,
      ) ||
      isFreshReferenceExpression(
        unwrapped.right,
        sourceCode,
        selectFn,
        seenIdentifiers,
      )
    )
  }

  if (unwrapped.type === AST_NODE_TYPES.SequenceExpression) {
    const last = unwrapped.expressions.at(-1)
    return last !== undefined
      ? isFreshReferenceExpression(last, sourceCode, selectFn, seenIdentifiers)
      : false
  }

  // Follow single-hop `const` bindings declared inside the inline `select` function.
  if (unwrapped.type === AST_NODE_TYPES.Identifier) {
    if (seenIdentifiers.has(unwrapped.name)) {
      return false
    }
    const variable = findVariable(
      sourceCode.getScope(unwrapped),
      unwrapped.name,
    )
    if (variable !== null && variable.defs.length === 1) {
      const def = variable.defs[0]
      if (
        def !== undefined &&
        def.node.type === AST_NODE_TYPES.VariableDeclarator &&
        def.parent?.type === AST_NODE_TYPES.VariableDeclaration &&
        def.parent.kind === 'const' &&
        def.node.init !== null &&
        def.node.range[0] >= selectFn.range[0] &&
        def.node.range[1] <= selectFn.range[1]
      ) {
        seenIdentifiers.add(unwrapped.name)
        return isFreshReferenceExpression(
          def.node.init,
          sourceCode,
          selectFn,
          seenIdentifiers,
        )
      }
    }
  }

  return false
}

function collectReturnExpressions(
  statement: TSESTree.Statement | null | undefined,
  results: Array<TSESTree.Expression>,
): void {
  if (statement === null || statement === undefined) {
    return
  }

  switch (statement.type) {
    case AST_NODE_TYPES.ReturnStatement:
      if (statement.argument !== null) {
        results.push(statement.argument)
      }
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

function selectReturnsFreshReference(
  selectFn: SelectFunction,
  sourceCode: Readonly<TSESLint.SourceCode>,
): boolean {
  if (selectFn.body.type !== AST_NODE_TYPES.BlockStatement) {
    return isFreshReferenceExpression(
      selectFn.body,
      sourceCode,
      selectFn,
      new Set(),
    )
  }

  const returnExpressions: Array<TSESTree.Expression> = []
  collectReturnExpressions(selectFn.body, returnExpressions)

  return returnExpressions.some((expr) =>
    isFreshReferenceExpression(expr, sourceCode, selectFn, new Set()),
  )
}

export const name = 'require-structural-sharing'

export const rule = createRule({
  name,
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Require `structuralSharing` when a React TanStack Router hook `select` function returns a new object or array reference',
      recommended: 'warn',
    },
    messages: {
      requireStructuralSharing:
        '`select` in `{{hook}}` returns a new object or array reference on every call, which causes unnecessary React re-renders. Add `structuralSharing: true` (or `structuralSharing: false` to opt out for non-serializable values), or return a stable value.',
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
        if (resolved === null || !selectorHooksSet.has(resolved.importedName)) {
          return
        }

        const firstArg = node.arguments[0]
        if (
          firstArg === undefined ||
          firstArg.type === AST_NODE_TYPES.SpreadElement
        ) {
          return
        }

        const optionsArg = unwrapExpression(firstArg)
        if (optionsArg.type !== AST_NODE_TYPES.ObjectExpression) {
          return
        }

        let selectProperty: TSESTree.Property | null = null
        let hasStructuralSharing = false

        for (const prop of optionsArg.properties) {
          if (prop.type === AST_NODE_TYPES.SpreadElement) {
            return
          }

          const keyName = getPropertyKeyName(prop)
          if (keyName === null) {
            if (prop.computed) {
              hasStructuralSharing = true
            }
            continue
          }

          if (keyName === 'select') {
            selectProperty = prop
          } else if (keyName === 'structuralSharing') {
            hasStructuralSharing = !isUndefinedExpression(prop.value)
          }
        }

        if (selectProperty === null || hasStructuralSharing) {
          return
        }

        const selectValue = unwrapExpression(selectProperty.value)
        if (
          selectValue.type !== AST_NODE_TYPES.ArrowFunctionExpression &&
          selectValue.type !== AST_NODE_TYPES.FunctionExpression
        ) {
          return
        }

        if (selectReturnsFreshReference(selectValue, context.sourceCode)) {
          context.report({
            node: selectProperty,
            messageId: 'requireStructuralSharing',
            data: { hook: resolved.importedName },
          })
        }
      },
    }
  }),
})
