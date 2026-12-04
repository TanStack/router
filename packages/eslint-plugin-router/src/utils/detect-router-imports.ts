import { AST_NODE_TYPES } from '@typescript-eslint/utils'
import {
  findVariable,
  getMemberPropertyName,
  unwrapExpression,
} from './ast-utils'
import type { ESLintUtils, TSESTree } from '@typescript-eslint/utils'

type Create = Parameters<
  ReturnType<typeof ESLintUtils.RuleCreator>
>[0]['create']

type Context = Parameters<Create>[0]
type Options = Parameters<Create>[1]

export type ResolvedTanstackRouterImport = {
  importedName: string
  source: string
}

export type TanstackRouterImportHelpers = {
  isSpecificTanstackRouterImport: (
    node: TSESTree.Identifier,
    source: string,
  ) => boolean
  isTanstackRouterImport: (node: TSESTree.Identifier) => boolean
  resolveTanstackRouterImport: (
    callee: TSESTree.Node,
    source?: string,
  ) => ResolvedTanstackRouterImport | null
}

type EnhancedCreate = (
  context: Context,
  options: Options,
  helpers: TanstackRouterImportHelpers,
) => ReturnType<Create>

function isMatchingRouterSource(
  importSource: string,
  targetSource?: string,
): boolean {
  if (targetSource !== undefined) {
    return importSource === targetSource
  }
  return (
    importSource.startsWith('@tanstack/') && importSource.endsWith('-router')
  )
}

function getImportedName(specifier: TSESTree.ImportSpecifier): string {
  return specifier.imported.type === AST_NODE_TYPES.Identifier
    ? specifier.imported.name
    : specifier.imported.value
}

function resolveIdentifierImport(
  node: TSESTree.Identifier,
  context: Context,
  source?: string,
): ResolvedTanstackRouterImport | null {
  const variable = findVariable(context.sourceCode.getScope(node), node.name)
  if (variable === null) {
    return null
  }

  for (const def of variable.defs) {
    if (
      def.node.type === AST_NODE_TYPES.ImportSpecifier &&
      def.node.importKind !== 'type' &&
      def.parent?.type === AST_NODE_TYPES.ImportDeclaration &&
      def.parent.importKind !== 'type' &&
      isMatchingRouterSource(def.parent.source.value, source)
    ) {
      return {
        importedName: getImportedName(def.node),
        source: def.parent.source.value,
      }
    }
  }

  return null
}

function resolveNamespaceImport(
  node: TSESTree.Identifier,
  context: Context,
  source?: string,
): string | null {
  const variable = findVariable(context.sourceCode.getScope(node), node.name)
  if (variable === null) {
    return null
  }

  for (const def of variable.defs) {
    if (
      def.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier &&
      def.parent?.type === AST_NODE_TYPES.ImportDeclaration &&
      def.parent.importKind !== 'type' &&
      isMatchingRouterSource(def.parent.source.value, source)
    ) {
      return def.parent.source.value
    }
  }

  return null
}

export function detectTanstackRouterImports(create: EnhancedCreate): Create {
  return (context, optionsWithDefault) => {
    const helpers: TanstackRouterImportHelpers = {
      isSpecificTanstackRouterImport(node, source) {
        return resolveIdentifierImport(node, context, source) !== null
      },
      isTanstackRouterImport(node) {
        return resolveIdentifierImport(node, context) !== null
      },
      resolveTanstackRouterImport(callee, source) {
        const unwrapped = unwrapExpression(callee)

        if (unwrapped.type === AST_NODE_TYPES.Identifier) {
          return resolveIdentifierImport(unwrapped, context, source)
        }

        if (unwrapped.type === AST_NODE_TYPES.MemberExpression) {
          const object = unwrapExpression(unwrapped.object)
          if (object.type !== AST_NODE_TYPES.Identifier) {
            return null
          }
          const propertyName = getMemberPropertyName(unwrapped)
          if (propertyName === null) {
            return null
          }
          const resolvedSource = resolveNamespaceImport(object, context, source)
          if (resolvedSource === null) {
            return null
          }
          return {
            importedName: propertyName,
            source: resolvedSource,
          }
        }

        return null
      },
    }

    return create(context, optionsWithDefault, helpers)
  }
}
