import { AST_NODE_TYPES, ESLintUtils, TSESLint } from '@typescript-eslint/utils'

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
  MAX_HELPER_CALL_DEPTH,
  REACT_ROUTER_PACKAGE,
  REDUCE_METHODS,
  SLICE_OR_CONCAT_METHODS,
  STATIC_ARRAY_FRESH_METHODS,
  STATIC_OBJECT_FRESH_METHODS,
  curriedRouteFactories,
  directRouteFactories,
  routeBoundSelectorHooks,
  selectorHooks,
} from './constants'
import type { TSESTree } from '@typescript-eslint/utils'
import type { TanstackRouterImportHelpers } from '../../utils/detect-router-imports'
import type { ExtraRuleDocs } from '../../types'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const selectorHooksSet = new Set<string>(selectorHooks)
const routeBoundSelectorHooksSet = new Set<string>(routeBoundSelectorHooks)
const directRouteFactoriesSet = new Set<string>(directRouteFactories)
const curriedRouteFactoriesSet = new Set<string>(curriedRouteFactories)

type AnalyzableFunction =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionExpression
  | TSESTree.FunctionDeclaration

function isFreshAllocationLiteralOrConstructor(node: TSESTree.Node): boolean {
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

  return false
}

function resolveSameFileFunction(
  node: TSESTree.Identifier,
  sourceCode: Readonly<TSESLint.SourceCode>,
): AnalyzableFunction | null {
  const variable = findVariable(sourceCode.getScope(node), node.name)
  if (variable === null) {
    return null
  }

  const nonOverloadDefs = variable.defs.filter(
    (def) => def.node.type !== AST_NODE_TYPES.TSDeclareFunction,
  )
  if (nonOverloadDefs.length !== 1) {
    return null
  }

  const def = nonOverloadDefs[0]
  if (def === undefined) {
    return null
  }

  if (
    def.type === TSESLint.Scope.DefinitionType.FunctionName &&
    def.node.type === AST_NODE_TYPES.FunctionDeclaration
  ) {
    return def.node
  }

  if (
    def.type === TSESLint.Scope.DefinitionType.Variable &&
    def.node.id.type === AST_NODE_TYPES.Identifier &&
    def.parent.kind === 'const' &&
    def.node.init !== null
  ) {
    const init = unwrapExpression(def.node.init)
    if (
      init.type === AST_NODE_TYPES.ArrowFunctionExpression ||
      init.type === AST_NODE_TYPES.FunctionExpression
    ) {
      return init
    }
  }

  return null
}

function isReactRouterRouteFactoryCall(
  node: TSESTree.Node,
  helpers: Pick<TanstackRouterImportHelpers, 'resolveTanstackRouterImport'>,
): boolean {
  const unwrapped = unwrapExpression(node)
  if (unwrapped.type !== AST_NODE_TYPES.CallExpression) {
    return false
  }

  const direct = helpers.resolveTanstackRouterImport(
    unwrapped.callee,
    REACT_ROUTER_PACKAGE,
  )
  if (direct !== null && directRouteFactoriesSet.has(direct.importedName)) {
    return true
  }

  const innerCallee = unwrapExpression(unwrapped.callee)
  if (innerCallee.type === AST_NODE_TYPES.CallExpression) {
    const curried = helpers.resolveTanstackRouterImport(
      innerCallee.callee,
      REACT_ROUTER_PACKAGE,
    )
    if (
      curried !== null &&
      curriedRouteFactoriesSet.has(curried.importedName)
    ) {
      return true
    }
  }

  return false
}

function resolveSelectorHookName(
  callee: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>,
  helpers: Pick<TanstackRouterImportHelpers, 'resolveTanstackRouterImport'>,
): string | null {
  const resolved = helpers.resolveTanstackRouterImport(
    callee,
    REACT_ROUTER_PACKAGE,
  )
  if (resolved !== null && selectorHooksSet.has(resolved.importedName)) {
    return resolved.importedName
  }

  const unwrappedCallee = unwrapExpression(callee)
  if (unwrappedCallee.type !== AST_NODE_TYPES.MemberExpression) {
    return null
  }

  const methodName = getMemberPropertyName(unwrappedCallee)
  if (methodName === null || !routeBoundSelectorHooksSet.has(methodName)) {
    return null
  }

  const receiver = unwrapExpression(unwrappedCallee.object)
  if (isReactRouterRouteFactoryCall(receiver, helpers)) {
    return methodName
  }

  if (receiver.type === AST_NODE_TYPES.Identifier) {
    const variable = findVariable(sourceCode.getScope(receiver), receiver.name)
    if (variable !== null && variable.defs.length === 1) {
      const def = variable.defs[0]
      if (
        def !== undefined &&
        def.type === TSESLint.Scope.DefinitionType.Variable &&
        def.node.id.type === AST_NODE_TYPES.Identifier &&
        def.parent.kind === 'const' &&
        def.node.init !== null &&
        isReactRouterRouteFactoryCall(def.node.init, helpers)
      ) {
        return methodName
      }
    }
  }

  return null
}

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
  currentFn: AnalyzableFunction,
  seenIdentifiers: Set<string>,
  visitedFns: Set<AnalyzableFunction>,
  callDepth: number,
): boolean {
  const unwrapped = unwrapExpression(node)

  if (isFreshAllocationLiteralOrConstructor(unwrapped)) {
    return true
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

      if (REDUCE_METHODS.has(methodName)) {
        const initArg = unwrapped.arguments[1]
        return (
          initArg !== undefined &&
          initArg.type !== AST_NODE_TYPES.SpreadElement &&
          isFreshAllocationLiteralOrConstructor(initArg)
        )
      }
    }

    if (
      callee.type === AST_NODE_TYPES.Identifier &&
      callDepth < MAX_HELPER_CALL_DEPTH
    ) {
      const helperFn = resolveSameFileFunction(callee, sourceCode)
      if (helperFn !== null && !visitedFns.has(helperFn)) {
        const nextVisited = new Set(visitedFns)
        nextVisited.add(helperFn)
        return functionReturnsFreshReference(
          helperFn,
          sourceCode,
          nextVisited,
          callDepth + 1,
        )
      }
    }

    return false
  }

  if (unwrapped.type === AST_NODE_TYPES.ConditionalExpression) {
    return (
      isFreshReferenceExpression(
        unwrapped.consequent,
        sourceCode,
        currentFn,
        seenIdentifiers,
        visitedFns,
        callDepth,
      ) ||
      isFreshReferenceExpression(
        unwrapped.alternate,
        sourceCode,
        currentFn,
        seenIdentifiers,
        visitedFns,
        callDepth,
      )
    )
  }

  if (unwrapped.type === AST_NODE_TYPES.LogicalExpression) {
    if (unwrapped.operator === '&&') {
      return isFreshReferenceExpression(
        unwrapped.right,
        sourceCode,
        currentFn,
        seenIdentifiers,
        visitedFns,
        callDepth,
      )
    }
    return (
      isFreshReferenceExpression(
        unwrapped.left,
        sourceCode,
        currentFn,
        seenIdentifiers,
        visitedFns,
        callDepth,
      ) ||
      isFreshReferenceExpression(
        unwrapped.right,
        sourceCode,
        currentFn,
        seenIdentifiers,
        visitedFns,
        callDepth,
      )
    )
  }

  if (unwrapped.type === AST_NODE_TYPES.SequenceExpression) {
    const last = unwrapped.expressions.at(-1)
    return last !== undefined
      ? isFreshReferenceExpression(
          last,
          sourceCode,
          currentFn,
          seenIdentifiers,
          visitedFns,
          callDepth,
        )
      : false
  }

  // Follow single-hop `const` bindings declared inside the analyzed function.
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
        def.type === TSESLint.Scope.DefinitionType.Variable &&
        def.node.id.type === AST_NODE_TYPES.Identifier &&
        def.parent.kind === 'const' &&
        def.node.init !== null &&
        def.node.range[0] >= currentFn.range[0] &&
        def.node.range[1] <= currentFn.range[1]
      ) {
        seenIdentifiers.add(unwrapped.name)
        return isFreshReferenceExpression(
          def.node.init,
          sourceCode,
          currentFn,
          seenIdentifiers,
          visitedFns,
          callDepth,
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

function functionReturnsFreshReference(
  fn: AnalyzableFunction,
  sourceCode: Readonly<TSESLint.SourceCode>,
  visitedFns: Set<AnalyzableFunction>,
  callDepth: number,
): boolean {
  if (fn.body.type !== AST_NODE_TYPES.BlockStatement) {
    return isFreshReferenceExpression(
      fn.body,
      sourceCode,
      fn,
      new Set(),
      visitedFns,
      callDepth,
    )
  }

  const returnExpressions: Array<TSESTree.Expression> = []
  collectReturnExpressions(fn.body, returnExpressions)

  return returnExpressions.some((expr) =>
    isFreshReferenceExpression(
      expr,
      sourceCode,
      fn,
      new Set(),
      visitedFns,
      callDepth,
    ),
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
        const hookName = resolveSelectorHookName(
          node.callee,
          context.sourceCode,
          helpers,
        )
        if (hookName === null) {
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
        const selectFn =
          selectValue.type === AST_NODE_TYPES.ArrowFunctionExpression ||
          selectValue.type === AST_NODE_TYPES.FunctionExpression
            ? selectValue
            : selectValue.type === AST_NODE_TYPES.Identifier
              ? resolveSameFileFunction(selectValue, context.sourceCode)
              : null

        if (selectFn === null) {
          return
        }

        if (
          functionReturnsFreshReference(
            selectFn,
            context.sourceCode,
            new Set([selectFn]),
            0,
          )
        ) {
          context.report({
            node: selectProperty,
            messageId: 'requireStructuralSharing',
            data: { hook: hookName },
          })
        }
      },
    }
  }),
})
