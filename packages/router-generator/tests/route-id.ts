/**
 * The route constructor call a route file exports as `Route`, parsed: its id
 * argument is read by the types only, so no runtime check can see it.
 */
import { parseSync } from 'vite'
import { expect } from 'vitest'

const routerPackages = /^@tanstack\/(?:react|solid|vue)-router$/

export interface RouteCall {
  /** The router package export the callee is bound to, if any. */
  constructor: string | undefined
  id: string | undefined
}

type Node = Record<string, any>

function unwrap(node: Node | null | undefined): Node | undefined {
  let current = node ?? undefined
  while (
    current &&
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'TSNonNullExpression',
      'TSTypeAssertion',
      'ParenthesizedExpression',
    ].includes(current.type)
  ) {
    current = current.expression
  }
  return current
}

function stringValue(node: Node | undefined) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked as string
  }
  return undefined
}

function nameOf(node: Node) {
  return (node.type === 'Identifier' ? node.name : node.value) as string
}

export function routeCallOf(code: string, fileName = 'route.tsx'): RouteCall {
  const { constructor, id } = findRouteCall(code, fileName)
  return { constructor, id }
}

export interface RouteCallSpans {
  callee: [start: number, end: number]
  id: [start: number, end: number] | undefined
}

export function routeCallSpansOf(
  code: string,
  fileName = 'route.tsx',
): RouteCallSpans {
  const { callee, idArgument } = findRouteCall(code, fileName)
  return {
    callee: [callee.start, callee.end],
    id: idArgument && [idArgument.start, idArgument.end],
  }
}

function findRouteCall(code: string, fileName: string) {
  const { program, errors } = parseSync(fileName, code)
  if (errors.length) {
    throw new Error(errors.map((error) => error.message).join('\n'))
  }

  const bindings = new Map<string, string>()
  const namespaces = new Set<string>()
  const initializers = new Map<string, Node | undefined>()
  let exported: string | undefined

  const declare = (declaration: Node | null | undefined) => {
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (declarator.id.type === 'Identifier') {
          initializers.set(declarator.id.name, declarator.init)
        }
      }
    }
  }
  for (const statement of program.body as Array<Node>) {
    if (statement.type === 'ImportDeclaration') {
      if (
        !routerPackages.test(statement.source.value) ||
        statement.importKind === 'type'
      ) {
        continue
      }
      for (const specifier of statement.specifiers) {
        if (specifier.type === 'ImportNamespaceSpecifier') {
          namespaces.add(specifier.local.name)
        } else if (
          specifier.type === 'ImportSpecifier' &&
          specifier.importKind !== 'type'
        ) {
          bindings.set(specifier.local.name, nameOf(specifier.imported))
        }
      }
    } else if (statement.type === 'VariableDeclaration') {
      declare(statement)
    } else if (statement.type === 'ExportNamedDeclaration') {
      declare(statement.declaration)
      if (
        statement.declaration?.type === 'VariableDeclaration' &&
        statement.declaration.declarations.some(
          (declarator: Node) =>
            declarator.id.type === 'Identifier' &&
            declarator.id.name === 'Route',
        )
      ) {
        exported = 'Route'
      }
      if (!statement.source) {
        for (const specifier of statement.specifiers) {
          if (nameOf(specifier.exported) === 'Route') {
            exported = nameOf(specifier.local)
          }
        }
      }
    }
  }

  const route = exported === undefined ? undefined : initializers.get(exported)
  const call = unwrap(route)
  if (call?.type !== 'CallExpression') {
    throw new Error('The route file exports no Route created by a call')
  }
  // `createFileRoute('/id')(options)`, or `createRootRoute(options)`
  const factory = unwrap(call.callee)
  const constructorCall = factory?.type === 'CallExpression' ? factory : call
  const callee = unwrap(constructorCall.callee)
  let constructor: string | undefined
  if (callee?.type === 'Identifier') {
    constructor = bindings.get(callee.name)
  } else if (
    callee?.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    namespaces.has(callee.object.name)
  ) {
    constructor = callee.property.name
  }
  const idArgument: Node | undefined =
    constructorCall === call ? undefined : constructorCall.arguments[0]
  return {
    constructor,
    id: stringValue(unwrap(idArgument)),
    callee: constructorCall.callee as Node,
    idArgument,
  }
}

export function routeIdOf(code: string): Promise<string | undefined> {
  return Promise.resolve(routeCallOf(code).id)
}

/**
 * The quotes of `code`'s string literals that hold no quote (JSX attributes
 * and `skip` aside), and how many semicolon-able statements end with one.
 */
export function codeStyle(
  code: string,
  fileName: string,
  skip?: readonly [number, number],
) {
  const { program, errors } = parseSync(fileName, code)
  expect(errors).toEqual([])
  const quotes = new Set<string>()
  let statements = 0
  let withSemicolon = 0
  const visit = (node: unknown, parent?: Record<string, any>): void => {
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, parent))
      return
    }
    if (!node || typeof node !== 'object') {
      return
    }
    const record = node as Record<string, any>
    if (record.type === 'JSXAttribute') {
      return
    }
    if (
      record.type === 'Literal' &&
      typeof record.value === 'string' &&
      !/["']/.test(record.value) &&
      !(skip && record.start >= skip[0] && record.end <= skip[1])
    ) {
      quotes.add(String(record.raw)[0]!)
    }
    if (
      ([
        'ImportDeclaration',
        'ExpressionStatement',
        'ReturnStatement',
        'VariableDeclaration',
      ].includes(record.type) &&
        !(parent?.type ?? '').startsWith('For') &&
        parent?.type !== 'ExportNamedDeclaration') ||
      (record.type === 'ExportNamedDeclaration' &&
        record.declaration?.type === 'VariableDeclaration')
    ) {
      statements++
      if (code.slice(record.start, record.end).endsWith(';')) {
        withSemicolon++
      }
    }
    for (const value of Object.values(record)) {
      visit(value, record)
    }
  }
  visit(program)
  return { quotes: [...quotes], statements, withSemicolon }
}
