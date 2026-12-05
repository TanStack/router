import * as fs from 'node:fs'
import { createRequire } from 'node:module'
import * as path from 'node:path'
import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'

import { getStaticName, isUndefined, unwrap } from '../../utils/ast'
import { getDocsUrl } from '../../utils/get-docs-url'
import type { TSESLint, TSESTree } from '@typescript-eslint/utils'
import type * as ts from 'typescript'
import type { ExtraRuleDocs } from '../../types'

type TypeScriptModule = typeof ts

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

const SUPPORTED_HOOK_NAMES = new Set([
  'useRouterState',
  'useMatch',
  'useMatches',
  'useParentMatches',
  'useChildMatches',
  'useLoaderData',
  'useLoaderDeps',
  'useParams',
  'useSearch',
  'useLocation',
  'useRouteContext',
])

const ROUTE_HOOK_TYPE_TO_NAME = new Map<string, string>([
  ['UseMatchRoute', 'useMatch'],
  ['UseLoaderDataRoute', 'useLoaderData'],
  ['UseLoaderDepsRoute', 'useLoaderDeps'],
  ['UseParamsRoute', 'useParams'],
  ['UseSearchRoute', 'useSearch'],
  ['UseRouteContextRoute', 'useRouteContext'],
])

const TANSTACK_REACT_ROUTER_PATH_RE =
  /^(?:.*[/\\])?@tanstack[/\\]react-router[/\\](.*)$/
const MONOREPO_REACT_ROUTER_PATH_RE =
  /^((?:.*[/\\])?packages[/\\]react-router)[/\\](.*)$/
const NESTED_NODE_MODULES_RE = /(?:^|[/\\])node_modules[/\\]/

// AST expression types that can never evaluate to an options object with `select`.
const NON_OPTIONS_ARG_TYPES = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.Literal,
  AST_NODE_TYPES.TemplateLiteral,
  AST_NODE_TYPES.ArrayExpression,
  AST_NODE_TYPES.ArrowFunctionExpression,
  AST_NODE_TYPES.FunctionExpression,
  AST_NODE_TYPES.UnaryExpression,
  AST_NODE_TYPES.BinaryExpression,
  AST_NODE_TYPES.UpdateExpression,
  AST_NODE_TYPES.JSXElement,
  AST_NODE_TYPES.JSXFragment,
])

// Built-in / host object types that are not plain JSON objects at runtime
// (including ones like `Error` or narrowed `ReactElement` that may lack methods).
const NON_PLAIN_OBJECT_NAMES = new Set([
  'Date',
  'RegExp',
  'Error',
  'EvalError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'TypeError',
  'URIError',
  'AggregateError',
  'Map',
  'ReadonlyMap',
  'Set',
  'ReadonlySet',
  'WeakMap',
  'WeakSet',
  'Promise',
  'PromiseLike',
  'ArrayBuffer',
  'SharedArrayBuffer',
  'DataView',
  'URL',
  'URLSearchParams',
  'AbortController',
  'AbortSignal',
  'Headers',
  'Request',
  'Response',
  'FormData',
  'Blob',
  'File',
  'Event',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'ReactElement',
  'ReactPortal',
  'Function',
  'Object',
  'String',
  'Number',
  'Boolean',
  'Symbol',
  'BigInt',
])

const BUILTIN_OR_REACT_LIB_RE =
  /[/\\](?:@types[/\\](?:react|node|web)|undici-types)[/\\]/

const MAX_TYPE_NODES = 250

const programTsCache = new WeakMap<ts.Program, TypeScriptModule | null>()
const programDefaultSharingCache = new WeakMap<
  ts.Program,
  WeakMap<ts.Type, boolean>
>()
const packageDirIsReactRouterCache = new Map<string, boolean>()
const sourceFileIsReactRouterCache = new WeakMap<ts.SourceFile, boolean>()

function isMatchingTypeScriptModule(
  candidate: unknown,
  stringTypeFlags: number | undefined,
  sourceFileKind: number | undefined,
): candidate is TypeScriptModule {
  if (typeof candidate !== 'object' || candidate === null) {
    return false
  }
  const mod = candidate as Partial<TypeScriptModule>
  if (
    typeof mod.isCallExpression !== 'function' ||
    typeof mod.TypeFlags?.String !== 'number' ||
    typeof mod.SyntaxKind?.SourceFile !== 'number'
  ) {
    return false
  }
  if (
    stringTypeFlags !== undefined &&
    mod.TypeFlags.String !== stringTypeFlags
  ) {
    return false
  }
  if (
    sourceFileKind !== undefined &&
    mod.SyntaxKind.SourceFile !== sourceFileKind
  ) {
    return false
  }
  return true
}

function tryRequireTypeScript(fromPath: string): unknown {
  try {
    return createRequire(fromPath)('typescript')
  } catch {
    return null
  }
}

// Resolve the exact `typescript` instance that created `services.program` so
// `ts.TypeFlags` and `ts.SyntaxKind` enums match across TypeScript 5.x/6.x
// and JavaScript-only users without `typescript` installed are unaffected.
function getTypeScriptModule(
  program: ts.Program,
  checker: ts.TypeChecker,
  sourceFileKind: number | undefined,
  filename: string,
  cwd: string,
): TypeScriptModule | null {
  const cached = programTsCache.get(program)
  if (cached !== undefined) {
    return cached
  }

  const stringTypeFlags = (
    checker as { getStringType?: () => ts.Type }
  ).getStringType?.().flags

  let resolved: TypeScriptModule | null = null

  // First try resolving `typescript` from `@typescript-eslint/typescript-estree`
  // (the package that created `services.program`), then scan loaded `typescript`
  // entries in Node's module cache to avoid duplicate loads and pnpm mismatches.
  try {
    const req = createRequire(path.join(cwd, 'package.json'))
    const cacheEntries = Object.entries(req.cache)

    for (const [cacheKey] of cacheEntries) {
      if (
        cacheKey.includes('@typescript-eslint') &&
        cacheKey.includes('typescript-estree')
      ) {
        const candidate = tryRequireTypeScript(cacheKey)
        if (
          isMatchingTypeScriptModule(candidate, stringTypeFlags, sourceFileKind)
        ) {
          resolved = candidate
          break
        }
      }
    }

    if (!resolved) {
      for (const [cacheKey, mod] of cacheEntries) {
        if (
          (cacheKey.endsWith('typescript.js') ||
            cacheKey.endsWith('typescript.cjs')) &&
          isMatchingTypeScriptModule(
            mod?.exports,
            stringTypeFlags,
            sourceFileKind,
          )
        ) {
          resolved = mod.exports
          break
        }
      }
    }
  } catch {
    // Fall through to path-based resolution.
  }

  if (!resolved) {
    const probePaths = [
      path.isAbsolute(filename) ? filename : path.join(cwd, 'package.json'),
      path.join(program.getCurrentDirectory(), 'package.json'),
      path.join(cwd, 'package.json'),
      path.join(process.cwd(), 'package.json'),
    ]

    for (const probePath of probePaths) {
      const candidate = tryRequireTypeScript(probePath)
      if (
        isMatchingTypeScriptModule(candidate, stringTypeFlags, sourceFileKind)
      ) {
        resolved = candidate
        break
      }
    }
  }

  programTsCache.set(program, resolved)
  return resolved
}

function getCalleeName(callee: TSESTree.Expression): string | null {
  const unwrapped = unwrap(callee)
  if (unwrapped.type === AST_NODE_TYPES.Identifier) {
    return unwrapped.name
  }
  if (unwrapped.type === AST_NODE_TYPES.MemberExpression) {
    return getStaticName(unwrapped.property, unwrapped.computed)
  }
  if (unwrapped.type === AST_NODE_TYPES.ChainExpression) {
    return getCalleeName(unwrapped.expression)
  }
  return null
}

interface ObjectOptionsSummary {
  hasExplicitStructuralSharing: boolean
  hasStructuralSharingKey: boolean
  hasDynamicOrSpreadAfterSS: boolean
  hasStaticSelect: boolean
  hasPossibleSelect: boolean
  hasDefinitelyPresentSelect: boolean
}

function inspectObjectOptions(
  obj: TSESTree.ObjectExpression,
): ObjectOptionsSummary {
  let hasExplicitStructuralSharing = false
  let hasStructuralSharingKey = false
  let hasDynamicOrSpreadAfterSS = false
  let hasStaticSelect = false
  let hasPossibleSelect = false
  let hasDefinitelyPresentSelect = false

  for (const prop of obj.properties) {
    if (prop.type === AST_NODE_TYPES.SpreadElement) {
      hasDynamicOrSpreadAfterSS = true
      hasPossibleSelect = true
      hasDefinitelyPresentSelect = false
      continue
    }

    const key = getStaticName(prop.key, prop.computed)
    if (key === null && prop.computed) {
      hasDynamicOrSpreadAfterSS = true
      hasPossibleSelect = true
      hasDefinitelyPresentSelect = false
      continue
    }

    if (key === 'structuralSharing' && prop.kind !== 'set') {
      hasStructuralSharingKey = true
      hasExplicitStructuralSharing =
        prop.kind === 'get' || !isUndefined(prop.value)
      hasDynamicOrSpreadAfterSS = false
    } else if (key === 'select') {
      if (prop.kind === 'set') {
        hasDefinitelyPresentSelect = false
      } else {
        const present = prop.kind === 'get' || !isUndefined(prop.value)
        hasStaticSelect = present
        hasPossibleSelect = present
        const unwrappedValue = prop.kind === 'get' ? null : unwrap(prop.value)
        hasDefinitelyPresentSelect =
          unwrappedValue !== null &&
          (unwrappedValue.type === AST_NODE_TYPES.ArrowFunctionExpression ||
            unwrappedValue.type === AST_NODE_TYPES.FunctionExpression)
      }
    }
  }

  return {
    hasExplicitStructuralSharing,
    hasStructuralSharingKey,
    hasDynamicOrSpreadAfterSS,
    hasStaticSelect,
    hasPossibleSelect,
    hasDefinitelyPresentSelect,
  }
}

function isStrictNullChecksEnabled(
  program: ts.Program,
  tsMod: TypeScriptModule,
): boolean {
  const options = program.getCompilerOptions()
  if (typeof options.strictNullChecks === 'boolean') {
    return options.strictNullChecks
  }
  if (typeof options.strict === 'boolean') {
    return options.strict
  }
  // TypeScript 6.0+ enables `strict` (including `strictNullChecks`) by default.
  const major = Number.parseInt(tsMod.version, 10)
  return Number.isFinite(major) && major >= 6
}

function isTanStackReactRouterPackageDir(packageDir: string): boolean {
  const cached = packageDirIsReactRouterCache.get(packageDir)
  if (cached !== undefined) {
    return cached
  }

  let isMatch = false
  try {
    const raw = fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')
    const pkg: unknown = JSON.parse(raw)
    isMatch =
      typeof pkg === 'object' &&
      pkg !== null &&
      (pkg as { name?: unknown }).name === '@tanstack/react-router'
  } catch {
    isMatch = false
  }

  packageDirIsReactRouterCache.set(packageDir, isMatch)
  return isMatch
}

function isReactRouterFileName(fileName: string): boolean {
  const pkgMatch = TANSTACK_REACT_ROUTER_PATH_RE.exec(fileName)
  if (pkgMatch) {
    return !NESTED_NODE_MODULES_RE.test(pkgMatch[1]!)
  }
  const monoMatch = MONOREPO_REACT_ROUTER_PATH_RE.exec(fileName)
  if (monoMatch && !NESTED_NODE_MODULES_RE.test(monoMatch[2]!)) {
    return isTanStackReactRouterPackageDir(path.resolve(monoMatch[1]!))
  }
  return false
}

function isReactRouterSourceFile(sourceFile: ts.SourceFile): boolean {
  const cached = sourceFileIsReactRouterCache.get(sourceFile)
  if (cached !== undefined) {
    return cached
  }
  const result = isReactRouterFileName(sourceFile.fileName)
  sourceFileIsReactRouterCache.set(sourceFile, result)
  return result
}

function isFromReactRouter(decl: ts.Declaration, tsMod: TypeScriptModule) {
  if (isReactRouterSourceFile(decl.getSourceFile())) {
    return true
  }
  let current: ts.Node = decl
  while (!tsMod.isSourceFile(current)) {
    current = current.parent
    if (
      tsMod.isModuleDeclaration(current) &&
      tsMod.isStringLiteral(current.name) &&
      current.name.text === '@tanstack/react-router'
    ) {
      return true
    }
  }
  return false
}

function isDefinitelyNonRouterDeclaration(
  decl: ts.Declaration,
  symbolFlags: ts.SymbolFlags,
  tsMod: TypeScriptModule,
): boolean {
  if (
    (decl.flags & tsMod.NodeFlags.JavaScriptFile) !== 0 ||
    isFromReactRouter(decl, tsMod)
  ) {
    return false
  }
  if (tsMod.isFunctionDeclaration(decl)) {
    return (symbolFlags & tsMod.SymbolFlags.Function) !== 0
  }
  if (tsMod.isMethodDeclaration(decl) || tsMod.isMethodSignature(decl)) {
    return (symbolFlags & tsMod.SymbolFlags.Method) !== 0
  }
  if (tsMod.isVariableDeclaration(decl)) {
    if ((symbolFlags & tsMod.SymbolFlags.Variable) === 0) {
      return false
    }
    if (decl.type) {
      return tsMod.isFunctionTypeNode(decl.type)
    }
    if (
      decl.initializer &&
      tsMod.isVariableDeclarationList(decl.parent) &&
      (decl.parent.flags & tsMod.NodeFlags.Const) !== 0
    ) {
      let init: ts.Expression = decl.initializer
      while (tsMod.isParenthesizedExpression(init)) {
        init = init.expression
      }
      return tsMod.isArrowFunction(init) || tsMod.isFunctionExpression(init)
    }
  }
  return false
}

// Cheap symbol pre-check before `checker.getResolvedSignature(tsCall)` so
// non-router hooks (e.g. React's `useState`/`useRef`/`useContext` or user
// hooks) skip full overload resolution and generic inference.
function isDefinitelyNonRouterCallee(
  calleeExpr: ts.Expression,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  let expr = calleeExpr
  while (tsMod.isParenthesizedExpression(expr)) {
    expr = expr.expression
  }
  if (!tsMod.isIdentifier(expr) && !tsMod.isPropertyAccessExpression(expr)) {
    return false
  }
  let sym = checker.getSymbolAtLocation(expr)
  if (!sym) {
    return false
  }
  if (sym.flags & tsMod.SymbolFlags.Alias) {
    sym = checker.getAliasedSymbol(sym)
    if (sym.flags & tsMod.SymbolFlags.Alias) {
      return false
    }
  }
  const decls = sym.declarations
  if (!decls || decls.length === 0) {
    return false
  }
  const symFlags = sym.flags
  return decls.every((decl) =>
    isDefinitelyNonRouterDeclaration(decl, symFlags, tsMod),
  )
}

function getTanStackReactRouterHookName(
  decl: ts.Declaration,
  tsMod: TypeScriptModule,
): string | null {
  if (!isFromReactRouter(decl, tsMod)) {
    return null
  }
  if (
    tsMod.isFunctionDeclaration(decl) &&
    decl.name &&
    SUPPORTED_HOOK_NAMES.has(decl.name.text)
  ) {
    return decl.name.text
  }
  if (
    tsMod.isFunctionTypeNode(decl) &&
    tsMod.isTypeAliasDeclaration(decl.parent)
  ) {
    return ROUTE_HOOK_TYPE_TO_NAME.get(decl.parent.name.text) ?? null
  }
  if (
    (tsMod.isMethodDeclaration(decl) || tsMod.isMethodSignature(decl)) &&
    tsMod.isIdentifier(decl.name) &&
    SUPPORTED_HOOK_NAMES.has(decl.name.text)
  ) {
    return decl.name.text
  }
  return null
}

function isAlwaysTrueLiteral(
  type: ts.Type,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  if (type.flags & tsMod.TypeFlags.BooleanLiteral) {
    return checker.typeToString(type) === 'true'
  }
  return false
}

function typeAllowsTrue(
  type: ts.Type,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  if (type.flags & (tsMod.TypeFlags.Any | tsMod.TypeFlags.Boolean)) {
    return true
  }
  if (type.flags & tsMod.TypeFlags.BooleanLiteral) {
    return checker.typeToString(type) === 'true'
  }
  if (type.isUnion()) {
    return type.types.some((t) => typeAllowsTrue(t, checker, tsMod))
  }
  return false
}

function paramAllowsStructuralSharingTrue(
  paramType: ts.Type,
  location: ts.Node,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  const nonNullParam = checker.getNonNullableType(paramType)
  if (
    (nonNullParam.flags &
      (tsMod.TypeFlags.Never |
        tsMod.TypeFlags.Any |
        tsMod.TypeFlags.Unknown |
        tsMod.TypeFlags.Undefined |
        tsMod.TypeFlags.Null)) !==
    0
  ) {
    return false
  }
  const constituents = nonNullParam.isUnion()
    ? nonNullParam.types
    : [nonNullParam]
  return (
    constituents.length > 0 &&
    constituents.every((branch) => {
      const ssProp = checker.getPropertyOfType(branch, 'structuralSharing')
      return (
        ssProp !== undefined &&
        typeAllowsTrue(
          checker.getTypeOfSymbolAtLocation(ssProp, location),
          checker,
          tsMod,
        )
      )
    })
  )
}

function typeIncludesNullOrUndefined(
  type: ts.Type,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
  seen = new Set<ts.Type>(),
): boolean {
  if (seen.has(type)) {
    return false
  }
  seen.add(type)
  const nullishFlags = tsMod.TypeFlags.Undefined | tsMod.TypeFlags.Null
  if ((type.flags & nullishFlags) !== 0) {
    return true
  }
  if (type.isUnion()) {
    return type.types.some((t) =>
      typeIncludesNullOrUndefined(t, checker, tsMod, seen),
    )
  }
  if ((type.flags & tsMod.TypeFlags.TypeParameter) !== 0) {
    const constraint = checker.getBaseConstraintOfType(type)
    if (constraint) {
      return typeIncludesNullOrUndefined(constraint, checker, tsMod, seen)
    }
  }
  return false
}

function isDefaultStructuralSharingEnabledForRouter(
  routerType: ts.Type,
  location: ts.Node,
  program: ts.Program,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  let cache = programDefaultSharingCache.get(program)
  if (!cache) {
    cache = new WeakMap<ts.Type, boolean>()
    programDefaultSharingCache.set(program, cache)
  }
  const cached = cache.get(routerType)
  if (cached !== undefined) {
    return cached
  }

  let result = false
  if (routerType.isUnion()) {
    result =
      routerType.types.length > 0 &&
      routerType.types.every((t) =>
        isDefaultStructuralSharingEnabledForRouter(
          t,
          location,
          program,
          checker,
          tsMod,
        ),
      )
  } else {
    const optionsProp = checker.getPropertyOfType(routerType, 'options')
    if (optionsProp) {
      const optionsType = checker.getNonNullableType(
        checker.getTypeOfSymbolAtLocation(optionsProp, location),
      )
      const dssProp = checker.getPropertyOfType(
        optionsType,
        'defaultStructuralSharing',
      )
      if (dssProp) {
        const dssType = checker.getNonNullableType(
          checker.getTypeOfSymbolAtLocation(dssProp, location),
        )
        result = isAlwaysTrueLiteral(dssType, checker, tsMod)
      }
    }
  }

  cache.set(routerType, result)
  return result
}

function getTsPropertyName(
  name: ts.PropertyName,
  tsMod: TypeScriptModule,
): string | null {
  if (tsMod.isIdentifier(name) || tsMod.isStringLiteral(name)) {
    return name.text
  }
  if (tsMod.isComputedPropertyName(name)) {
    const expr = name.expression
    if (
      tsMod.isStringLiteral(expr) ||
      tsMod.isNoSubstitutionTemplateLiteral(expr)
    ) {
      return expr.text
    }
  }
  return null
}

function unwrapTsExpression(
  expr: ts.Expression,
  tsMod: TypeScriptModule,
): ts.Expression {
  let current = expr
  while (
    tsMod.isParenthesizedExpression(current) ||
    tsMod.isAsExpression(current) ||
    tsMod.isSatisfiesExpression(current) ||
    tsMod.isTypeAssertionExpression(current) ||
    tsMod.isNonNullExpression(current)
  ) {
    current = current.expression
  }
  return current
}

function tsExprMayFallBackToContextRouter(
  expr: ts.Expression,
  tsMod: TypeScriptModule,
  ignoreNullish = false,
): boolean {
  const current = unwrapTsExpression(expr, tsMod)
  if (
    current.kind === tsMod.SyntaxKind.NullKeyword ||
    (tsMod.isIdentifier(current) && current.text === 'undefined') ||
    tsMod.isVoidExpression(current)
  ) {
    return !ignoreNullish
  }
  if (tsMod.isConditionalExpression(current)) {
    return (
      tsExprMayFallBackToContextRouter(
        current.whenTrue,
        tsMod,
        ignoreNullish,
      ) ||
      tsExprMayFallBackToContextRouter(current.whenFalse, tsMod, ignoreNullish)
    )
  }
  if (tsMod.isBinaryExpression(current)) {
    const op = current.operatorToken.kind
    if (op === tsMod.SyntaxKind.AmpersandAmpersandToken) {
      // `useRouterState` uses `opts?.router || contextRouter`, so any falsy
      // (including non-nullish falsy like `false`) left operand of `&&` can
      // survive `??` and fall back to the context router (or no-op in a spread).
      return true
    }
    if (op === tsMod.SyntaxKind.BarBarToken) {
      return tsExprMayFallBackToContextRouter(
        current.right,
        tsMod,
        ignoreNullish,
      )
    }
    if (op === tsMod.SyntaxKind.QuestionQuestionToken) {
      // `??` replaces nullish left operands with `right`, but preserves
      // non-nullish falsy left operands (such as `false` from `&&`).
      return (
        tsExprMayFallBackToContextRouter(current.left, tsMod, true) ||
        tsExprMayFallBackToContextRouter(current.right, tsMod, ignoreNullish)
      )
    }
  }
  return false
}

function tsSpreadExprHasFallbackRouter(
  expr: ts.Expression,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  const current = unwrapTsExpression(expr, tsMod)
  if (tsMod.isObjectLiteralExpression(current)) {
    return hasFallbackRouterOverrideInObjectLiteral(current, checker, tsMod)
  }
  if (tsMod.isConditionalExpression(current)) {
    return (
      tsSpreadExprHasFallbackRouter(current.whenTrue, checker, tsMod) ||
      tsSpreadExprHasFallbackRouter(current.whenFalse, checker, tsMod)
    )
  }
  if (tsMod.isBinaryExpression(current)) {
    const op = current.operatorToken.kind
    if (op === tsMod.SyntaxKind.AmpersandAmpersandToken) {
      return tsSpreadExprHasFallbackRouter(current.right, checker, tsMod)
    }
    if (
      op === tsMod.SyntaxKind.BarBarToken ||
      op === tsMod.SyntaxKind.QuestionQuestionToken
    ) {
      return (
        tsSpreadExprHasFallbackRouter(current.left, checker, tsMod) ||
        tsSpreadExprHasFallbackRouter(current.right, checker, tsMod)
      )
    }
  }
  return false
}

function spreadAlwaysWritesRequiredRouter(
  spreadType: ts.Type,
  location: ts.Node,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  const constituents = spreadType.isUnion() ? spreadType.types : [spreadType]
  return (
    constituents.length > 0 &&
    constituents.every((branch) => {
      if (
        (branch.flags &
          (tsMod.TypeFlags.Any |
            tsMod.TypeFlags.Unknown |
            tsMod.TypeFlags.Never |
            tsMod.TypeFlags.Undefined |
            tsMod.TypeFlags.Null)) !==
        0
      ) {
        return false
      }
      const spreadRouterProp = checker.getPropertyOfType(branch, 'router')
      if (
        !spreadRouterProp ||
        (spreadRouterProp.flags & tsMod.SymbolFlags.Optional) !== 0
      ) {
        return false
      }
      const spreadRouterType = checker.getTypeOfSymbolAtLocation(
        spreadRouterProp,
        location,
      )
      return (
        (spreadRouterType.flags &
          (tsMod.TypeFlags.Any | tsMod.TypeFlags.Unknown)) ===
          0 && !typeIncludesNullOrUndefined(spreadRouterType, checker, tsMod)
      )
    })
  )
}

function hasFallbackRouterOverrideInObjectLiteral(
  argExpr: ts.Expression,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  const current = unwrapTsExpression(argExpr, tsMod)
  if (!tsMod.isObjectLiteralExpression(current)) {
    return false
  }
  let mayFallBack = false
  for (const prop of current.properties) {
    if (tsMod.isSpreadAssignment(prop)) {
      if (tsSpreadExprHasFallbackRouter(prop.expression, checker, tsMod)) {
        mayFallBack = true
      } else if (
        !tsExprMayFallBackToContextRouter(prop.expression, tsMod) &&
        spreadAlwaysWritesRequiredRouter(
          checker.getTypeAtLocation(prop.expression),
          prop,
          checker,
          tsMod,
        )
      ) {
        mayFallBack = false
      }
      continue
    }
    if (
      tsMod.isPropertyAssignment(prop) &&
      getTsPropertyName(prop.name, tsMod) === 'router'
    ) {
      mayFallBack = tsExprMayFallBackToContextRouter(prop.initializer, tsMod)
    } else if (
      (tsMod.isShorthandPropertyAssignment(prop) ||
        tsMod.isGetAccessorDeclaration(prop) ||
        tsMod.isMethodDeclaration(prop)) &&
      getTsPropertyName(prop.name, tsMod) === 'router'
    ) {
      mayFallBack = false
    }
  }
  return mayFallBack
}

function isRouterDefaultStructuralSharingEnabled(
  hookName: string,
  tsCall: ts.CallExpression,
  sig: ts.Signature,
  argType: ts.Type,
  program: ts.Program,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
  strictNullChecks: boolean,
): boolean {
  if (hookName === 'useRouterState') {
    const argConstituents = argType.isUnion() ? argType.types : [argType]
    let anyFallsBackToContext = false
    for (const branchType of argConstituents) {
      const routerProp = checker.getPropertyOfType(branchType, 'router')
      if (!routerProp) {
        anyFallsBackToContext = true
        continue
      }
      const rawRouterType = checker.getTypeOfSymbolAtLocation(
        routerProp,
        tsCall,
      )
      if (
        (rawRouterType.flags &
          (tsMod.TypeFlags.Any | tsMod.TypeFlags.Unknown)) !==
        0
      ) {
        // Explicit `router` override is `any` or `unknown`: do not assume the
        // context router's `defaultStructuralSharing: true` applies to it.
        return false
      }
      const nonNullRouterType = checker.getNonNullableType(rawRouterType)
      if (
        (nonNullRouterType.flags &
          (tsMod.TypeFlags.Never |
            tsMod.TypeFlags.Undefined |
            tsMod.TypeFlags.Null)) !==
        0
      ) {
        // `router: undefined` or `router: null` falls back to context router
        // (under `strictNullChecks: false`, `getNonNullableType` does not
        // narrow `undefined`/`null` to `never`).
        anyFallsBackToContext = true
        continue
      }
      if (
        !isDefaultStructuralSharingEnabledForRouter(
          nonNullRouterType,
          tsCall,
          program,
          checker,
          tsMod,
        )
      ) {
        return false
      }
      // If `opts.router` is optional or nullable, runtime falls back via
      // `opts?.router || contextRouter`, so the context router must also enable it.
      if (
        (routerProp.flags & tsMod.SymbolFlags.Optional) !== 0 ||
        typeIncludesNullOrUndefined(rawRouterType, checker, tsMod)
      ) {
        anyFallsBackToContext = true
      }
    }
    if (
      !strictNullChecks &&
      !anyFallsBackToContext &&
      tsCall.arguments[0] &&
      hasFallbackRouterOverrideInObjectLiteral(
        tsCall.arguments[0],
        checker,
        tsMod,
      )
    ) {
      anyFallsBackToContext = true
    }
    if (!anyFallsBackToContext) {
      return true
    }
  }

  // Only `useRouterState` accepts a runtime `router` override. Explicit type
  // arguments on hooks are erased at runtime and do not change the context router.
  const firstTypeParam = sig.declaration?.typeParameters?.[0]
  if (
    !firstTypeParam ||
    !tsMod.isTypeParameterDeclaration(firstTypeParam) ||
    !firstTypeParam.default
  ) {
    return false
  }
  const contextRouter = checker.getTypeFromTypeNode(firstTypeParam.default)
  return isDefaultStructuralSharingEnabledForRouter(
    contextRouter,
    tsCall,
    program,
    checker,
    tsMod,
  )
}

function isJsonPrimitiveFlag(flags: number, tsMod: TypeScriptModule): boolean {
  const jsonPrimitiveFlags =
    tsMod.TypeFlags.StringLike |
    tsMod.TypeFlags.NumberLike |
    tsMod.TypeFlags.BooleanLike |
    tsMod.TypeFlags.Null |
    tsMod.TypeFlags.Undefined |
    tsMod.TypeFlags.Void
  return (flags & jsonPrimitiveFlags) !== 0
}

function isPrimitiveFlag(flags: number, tsMod: TypeScriptModule): boolean {
  return (
    isJsonPrimitiveFlag(flags, tsMod) ||
    (flags & (tsMod.TypeFlags.BigIntLike | tsMod.TypeFlags.ESSymbolLike)) !== 0
  )
}

function isBuiltInOrReactDeclaration(
  symbol: ts.Symbol,
  program: ts.Program,
): boolean {
  const decls = symbol.getDeclarations()
  if (!decls) {
    return false
  }
  return decls.some((decl) => {
    const sf = decl.getSourceFile()
    return (
      program.isSourceFileDefaultLibrary(sf) ||
      BUILTIN_OR_REACT_LIB_RE.test(sf.fileName)
    )
  })
}

function isReadonlyArrayType(
  type: ts.Type,
  program: ts.Program,
  tsMod: TypeScriptModule,
): boolean {
  if ((type.flags & tsMod.TypeFlags.Object) === 0) {
    return false
  }
  const symbol = type.getSymbol()
  if (symbol?.name !== 'ReadonlyArray') {
    return false
  }
  const decls = symbol.getDeclarations()
  return (
    decls?.some((decl) =>
      program.isSourceFileDefaultLibrary(decl.getSourceFile()),
    ) ?? false
  )
}

function isArrayOrTupleType(
  type: ts.Type,
  program: ts.Program,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  return (
    checker.isTupleType(type) ||
    checker.isArrayType(type) ||
    isReadonlyArrayType(type, program, tsMod)
  )
}

function acceptsString(type: ts.Type, tsMod: TypeScriptModule): boolean {
  if ((type.flags & tsMod.TypeFlags.String) !== 0) {
    return true
  }
  if (type.isUnion()) {
    return type.types.some((t) => acceptsString(t, tsMod))
  }
  return false
}

function acceptsNumber(type: ts.Type, tsMod: TypeScriptModule): boolean {
  if (
    (type.flags & (tsMod.TypeFlags.Number | tsMod.TypeFlags.Enum)) !== 0 ||
    ((type.flags & tsMod.TypeFlags.EnumLiteral) !== 0 &&
      (type.flags & tsMod.TypeFlags.NumberLiteral) !== 0)
  ) {
    return true
  }
  if (type.isUnion()) {
    return type.types.some((t) => acceptsNumber(t, tsMod))
  }
  return false
}

// `ValidateJSON<T>` checks `((...args: Array<any>) => any) extends T`. Plain
// object types whose required properties are all a subset of `Function`'s own
// properties (e.g. `{}`, `{ name: string }`, `{ length: number }`) satisfy that
// check and fail `ValidateJSON`, including on unregistered routers where
// `StructuralSharingOption` short-circuits.
function isFunctionSupertypeObject(
  props: Array<ts.Symbol>,
  location: ts.Node,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  let hasRequiredProp = false
  for (const prop of props) {
    if ((prop.flags & tsMod.SymbolFlags.Optional) !== 0) {
      continue
    }
    hasRequiredProp = true
    if (prop.name === 'prototype' || prop.name === 'arguments') {
      continue
    }
    const propType = checker.getTypeOfSymbolAtLocation(prop, location)
    if (
      (prop.name === 'name' && acceptsString(propType, tsMod)) ||
      (prop.name === 'length' && acceptsNumber(propType, tsMod))
    ) {
      continue
    }
    return false
  }
  // Empty `{}` (`props.length === 0`) is a supertype of `Function`; an object
  // with only optional properties is a weak type and fails `Fn extends T`.
  return props.length === 0 || hasRequiredProp
}

function hasPrivateOrProtectedModifier(
  symbol: ts.Symbol,
  tsMod: TypeScriptModule,
): boolean {
  const decls = symbol.getDeclarations()
  if (!decls) {
    return false
  }
  for (const decl of decls) {
    if (tsMod.canHaveModifiers(decl)) {
      const modifiers = tsMod.getModifiers(decl)
      if (
        modifiers?.some(
          (m) =>
            m.kind === tsMod.SyntaxKind.PrivateKeyword ||
            m.kind === tsMod.SyntaxKind.ProtectedKeyword,
        )
      ) {
        return true
      }
    }
  }
  return false
}

function isPlainObjectCandidate(
  type: ts.Type,
  program: ts.Program,
  tsMod: TypeScriptModule,
): boolean {
  if (type.isClass()) {
    return false
  }
  const symbol = type.getSymbol()
  if (symbol) {
    if ((symbol.flags & tsMod.SymbolFlags.Class) !== 0) {
      return false
    }
    if (
      NON_PLAIN_OBJECT_NAMES.has(symbol.name) &&
      isBuiltInOrReactDeclaration(symbol, program)
    ) {
      return false
    }
  }
  return true
}

function isJsonCompatible(
  type: ts.Type,
  location: ts.Node,
  program: ts.Program,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
  visiting: Set<ts.Type>,
  visited: Set<ts.Type>,
): boolean {
  if (visiting.has(type)) {
    // Named object/interface cycles compile cleanly under `ValidateJSON`,
    // whereas recursive union/array cycles (e.g. `JsonValue`, `Array<Rec>`)
    // trigger TS2589 when `structuralSharing: true` is added.
    return !type.isUnion() && !isArrayOrTupleType(type, program, checker, tsMod)
  }
  if (visited.has(type)) {
    return true
  }
  if (visited.size + visiting.size >= MAX_TYPE_NODES) {
    return false
  }

  const { flags } = type

  if (isJsonPrimitiveFlag(flags, tsMod)) {
    return true
  }

  const forbiddenFlags =
    tsMod.TypeFlags.Any |
    tsMod.TypeFlags.Unknown |
    tsMod.TypeFlags.Never |
    tsMod.TypeFlags.BigIntLike |
    tsMod.TypeFlags.ESSymbolLike |
    tsMod.TypeFlags.NonPrimitive |
    tsMod.TypeFlags.TypeParameter |
    tsMod.TypeFlags.Index |
    tsMod.TypeFlags.IndexedAccess |
    tsMod.TypeFlags.Conditional |
    tsMod.TypeFlags.Substitution

  if ((flags & forbiddenFlags) !== 0) {
    return false
  }

  visiting.add(type)
  try {
    if (type.isUnion()) {
      if (
        type.types.length === 0 ||
        !type.types.every((t) =>
          isJsonCompatible(
            t,
            location,
            program,
            checker,
            tsMod,
            visiting,
            visited,
          ),
        )
      ) {
        return false
      }
      visited.add(type)
      return true
    }

    if (type.isIntersection()) {
      if (
        type.getCallSignatures().length > 0 ||
        type.getConstructSignatures().length > 0
      ) {
        return false
      }
      for (const part of type.types) {
        // Intersections containing a primitive (e.g. branded `string & { __brand: ... }`
        // or `(string & {})`) fail `ValidateJSON` because mapped types expand
        // primitive prototype methods.
        if (
          isPrimitiveFlag(part.flags, tsMod) ||
          (part.flags & forbiddenFlags) !== 0 ||
          part.getCallSignatures().length > 0 ||
          part.getConstructSignatures().length > 0 ||
          !isPlainObjectCandidate(part, program, tsMod)
        ) {
          return false
        }
      }
    }

    if (
      type.getCallSignatures().length > 0 ||
      type.getConstructSignatures().length > 0
    ) {
      return false
    }

    if (isArrayOrTupleType(type, program, checker, tsMod)) {
      const typeArgs = checker.getTypeArguments(type as ts.TypeReference)
      for (const arg of typeArgs) {
        if (
          !isJsonCompatible(
            arg,
            location,
            program,
            checker,
            tsMod,
            visiting,
            visited,
          )
        ) {
          return false
        }
      }
      visited.add(type)
      return true
    }

    if (
      !type.isIntersection() &&
      !isPlainObjectCandidate(type, program, tsMod)
    ) {
      return false
    }

    const stringIndex = checker.getIndexTypeOfType(type, tsMod.IndexKind.String)
    if (
      stringIndex &&
      !isJsonCompatible(
        stringIndex,
        location,
        program,
        checker,
        tsMod,
        visiting,
        visited,
      )
    ) {
      return false
    }

    const numberIndex = checker.getIndexTypeOfType(type, tsMod.IndexKind.Number)
    if (
      numberIndex &&
      !isJsonCompatible(
        numberIndex,
        location,
        program,
        checker,
        tsMod,
        visiting,
        visited,
      )
    ) {
      return false
    }

    const props = checker.getPropertiesOfType(type)
    if (
      !stringIndex &&
      !numberIndex &&
      isFunctionSupertypeObject(props, location, checker, tsMod)
    ) {
      return false
    }

    for (const prop of props) {
      if (
        (prop.flags &
          (tsMod.SymbolFlags.GetAccessor | tsMod.SymbolFlags.SetAccessor)) !==
          0 ||
        hasPrivateOrProtectedModifier(prop, tsMod)
      ) {
        return false
      }
      const propType = checker.getTypeOfSymbolAtLocation(prop, location)
      if (
        !isJsonCompatible(
          propType,
          location,
          program,
          checker,
          tsMod,
          visiting,
          visited,
        )
      ) {
        return false
      }
    }

    visited.add(type)
    return true
  } finally {
    visiting.delete(type)
  }
}

// `Object.is` already deduplicates primitives without structural sharing.
function containsShareableValue(
  type: ts.Type,
  tsMod: TypeScriptModule,
): boolean {
  if (isPrimitiveFlag(type.flags, tsMod)) {
    return false
  }
  if (type.isUnion()) {
    return type.types.some((t) => containsShareableValue(t, tsMod))
  }
  return true
}

function getSelectReturnTypes(
  selectType: ts.Type,
  tsMod: TypeScriptModule,
): Array<ts.Type> | null {
  if (
    (selectType.flags &
      (tsMod.TypeFlags.Never |
        tsMod.TypeFlags.Any |
        tsMod.TypeFlags.Unknown |
        tsMod.TypeFlags.Undefined |
        tsMod.TypeFlags.Null)) !==
    0
  ) {
    return null
  }
  const constituents = selectType.isUnion() ? selectType.types : [selectType]
  const returnTypes: Array<ts.Type> = []
  for (const fnType of constituents) {
    const callSigs = fnType.getCallSignatures()
    if (callSigs.length === 0) {
      return null
    }
    for (const callSig of callSigs) {
      returnTypes.push(callSig.getReturnType())
    }
  }
  return returnTypes.length > 0 ? returnTypes : null
}

function mayContainStructuralSharing(
  argType: ts.Type,
  location: ts.Node,
  checker: ts.TypeChecker,
  tsMod: TypeScriptModule,
): boolean {
  if (argType.isUnion() || argType.isIntersection()) {
    return argType.types.some((t) =>
      mayContainStructuralSharing(t, location, checker, tsMod),
    )
  }
  if (
    (argType.flags & (tsMod.TypeFlags.Any | tsMod.TypeFlags.Unknown)) !== 0 ||
    checker.getIndexTypeOfType(argType, tsMod.IndexKind.String) !== undefined
  ) {
    return true
  }
  const ssProp = checker.getPropertyOfType(argType, 'structuralSharing')
  if (!ssProp) {
    return false
  }
  const ssType = checker.getNonNullableType(
    checker.getTypeOfSymbolAtLocation(ssProp, location),
  )
  return (ssType.flags & tsMod.TypeFlags.Never) === 0
}

function buildAddStructuralSharingFix(
  sourceCode: Readonly<TSESLint.SourceCode>,
  optionsObj: TSESTree.ObjectExpression,
): TSESLint.ReportFixFunction | null {
  const lastProp = optionsObj.properties[optionsObj.properties.length - 1]
  if (!lastProp) {
    return null
  }
  const tokenAfterLastProp = sourceCode.getTokenAfter(lastProp)
  const trailingCommaToken =
    tokenAfterLastProp?.value === ',' ? tokenAfterLastProp : null
  const isMultiline = optionsObj.loc.start.line !== optionsObj.loc.end.line

  if (!isMultiline) {
    return (fixer) =>
      trailingCommaToken
        ? fixer.insertTextAfter(trailingCommaToken, ' structuralSharing: true,')
        : fixer.insertTextAfter(lastProp, ', structuralSharing: true')
  }

  const propLine = sourceCode.lines[lastProp.loc.start.line - 1] ?? ''
  const indent = /^\s*/.exec(propLine)?.[0] ?? ''

  return (fixer) =>
    trailingCommaToken
      ? fixer.insertTextAfter(
          trailingCommaToken,
          `\n${indent}structuralSharing: true,`,
        )
      : fixer.insertTextAfter(lastProp, `,\n${indent}structuralSharing: true`)
}

export const name = 'prefer-structural-sharing'

export const rule = createRule({
  name,
  meta: {
    type: 'suggestion',
    hasSuggestions: true,
    docs: {
      description:
        'Suggest enabling `structuralSharing: true` on React TanStack Router hook calls with `select` when the router does not enable `defaultStructuralSharing: true` and the selected value is structurally shareable',
      recommended: 'warn',
      requiresTypeChecking: true,
    },
    messages: {
      preferStructuralSharing:
        'Enable `structuralSharing: true` on `{{hook}}` (or set `defaultStructuralSharing: true` on the router) to preserve object and array references returned by `select` and avoid unnecessary React re-renders.',
      addStructuralSharing: 'Add `structuralSharing: true` to `{{hook}}`.',
    },
    schema: [],
  },
  defaultOptions: [],

  create(context) {
    // Gracefully skip files without TypeScript type information (e.g. JS
    // config files or files covered by `disableTypeChecked`).
    const services = context.sourceCode.parserServices
    if (!services?.program || !services.esTreeNodeToTSNodeMap) {
      return {}
    }
    const { program, esTreeNodeToTSNodeMap } = services
    const checker = program.getTypeChecker()
    const tsSourceFile = esTreeNodeToTSNodeMap.get(context.sourceCode.ast)
    const tsMod = getTypeScriptModule(
      program,
      checker,
      tsSourceFile.kind,
      context.filename,
      context.cwd,
    )
    if (!tsMod) {
      return {}
    }
    const strictNullChecks = isStrictNullChecksEnabled(program, tsMod)

    return {
      CallExpression(node) {
        if (node.arguments.length !== 1) {
          return
        }

        const arg0 = node.arguments[0]!
        if (arg0.type === AST_NODE_TYPES.SpreadElement) {
          return
        }

        const optionsNode = unwrap(arg0)
        let objSummary: ObjectOptionsSummary | null = null

        if (optionsNode.type === AST_NODE_TYPES.ObjectExpression) {
          objSummary = inspectObjectOptions(optionsNode)
          if (
            objSummary.hasExplicitStructuralSharing ||
            !objSummary.hasPossibleSelect ||
            (!strictNullChecks && !objSummary.hasDefinitelyPresentSelect)
          ) {
            return
          }
          // If `select` is not statically present, pre-filter by callee name
          // before touching the TypeScript type checker.
          if (!objSummary.hasStaticSelect) {
            const calleeName = getCalleeName(node.callee)
            if (!calleeName || !calleeName.startsWith('use')) {
              return
            }
          }
        } else {
          if (
            !strictNullChecks ||
            NON_OPTIONS_ARG_TYPES.has(optionsNode.type)
          ) {
            return
          }
          const calleeName = getCalleeName(node.callee)
          if (!calleeName || !calleeName.startsWith('use')) {
            return
          }
        }

        const tsCall = esTreeNodeToTSNodeMap.get(node)
        if (!tsMod.isCallExpression(tsCall)) {
          return
        }

        if (isDefinitelyNonRouterCallee(tsCall.expression, checker, tsMod)) {
          return
        }

        const sig = checker.getResolvedSignature(tsCall)
        if (!sig?.declaration) {
          return
        }

        const hookName = getTanStackReactRouterHookName(sig.declaration, tsMod)
        if (!hookName) {
          return
        }

        const tsArg0 = tsCall.arguments[0]
        if (!tsArg0) {
          return
        }

        const argType = checker.getNonNullableType(
          checker.getTypeAtLocation(tsArg0),
        )

        if (objSummary) {
          if (objSummary.hasDynamicOrSpreadAfterSS) {
            const hasUnknownSpread =
              optionsNode.type === AST_NODE_TYPES.ObjectExpression &&
              optionsNode.properties.some((prop) => {
                if (prop.type !== AST_NODE_TYPES.SpreadElement) {
                  return false
                }
                const tsSpread = esTreeNodeToTSNodeMap.get(prop.argument)
                const spreadType = checker.getNonNullableType(
                  checker.getTypeAtLocation(tsSpread),
                )
                return mayContainStructuralSharing(
                  spreadType,
                  tsCall,
                  checker,
                  tsMod,
                )
              })
            if (
              hasUnknownSpread ||
              mayContainStructuralSharing(argType, tsCall, checker, tsMod)
            ) {
              return
            }
          }
        } else if (
          mayContainStructuralSharing(argType, tsCall, checker, tsMod)
        ) {
          return
        }

        if (
          isRouterDefaultStructuralSharingEnabled(
            hookName,
            tsCall,
            sig,
            argType,
            program,
            checker,
            tsMod,
            strictNullChecks,
          )
        ) {
          return
        }

        const selectProp = checker.getPropertyOfType(argType, 'select')
        if (
          !selectProp ||
          (selectProp.flags & tsMod.SymbolFlags.Optional) !== 0
        ) {
          return
        }

        const selectReturnTypes = getSelectReturnTypes(
          checker.getTypeOfSymbolAtLocation(selectProp, tsCall),
          tsMod,
        )
        if (!selectReturnTypes) {
          return
        }

        // Respect TanStack Router's own `StructuralSharingOption` constraint on
        // the resolved call signature so suggestions never introduce type errors
        // (and hooks without `structuralSharing` on older versions are skipped).
        const firstParam = sig.parameters[0]
        if (
          !firstParam ||
          !paramAllowsStructuralSharingTrue(
            checker.getTypeOfSymbolAtLocation(firstParam, tsCall),
            tsCall,
            checker,
            tsMod,
          )
        ) {
          return
        }

        for (const retType of selectReturnTypes) {
          if (
            !isJsonCompatible(
              retType,
              tsCall,
              program,
              checker,
              tsMod,
              new Set(),
              new Set(),
            )
          ) {
            return
          }
        }

        if (
          !selectReturnTypes.some((retType) =>
            containsShareableValue(retType, tsMod),
          )
        ) {
          return
        }

        const fix =
          arg0.type === AST_NODE_TYPES.ObjectExpression &&
          !objSummary?.hasStructuralSharingKey
            ? buildAddStructuralSharingFix(context.sourceCode, arg0)
            : null

        context.report({
          node,
          messageId: 'preferStructuralSharing',
          data: { hook: hookName },
          ...(fix
            ? {
                suggest: [
                  {
                    messageId: 'addStructuralSharing',
                    data: { hook: hookName },
                    fix,
                  },
                ],
              }
            : {}),
        })
      },
    }
  },
})
