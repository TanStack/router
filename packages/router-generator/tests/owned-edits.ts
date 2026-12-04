/**
 * What the generator may change in a route file it keeps up (SPEC J1.1, J1.2):
 * the id argument, the constructor callee, and the import statements as long
 * as every binding and side-effect import stays (an own-named router
 * constructor import may go). Everything else keeps its bytes.
 */
import { parseSync } from 'vite'
import { expect } from 'vitest'
import { routeCallSpansOf } from './route-id'

const routerPackages = /^@tanstack\/(?:react|solid|vue)-router$/

const constructors = new Set([
  'createFileRoute',
  'createLazyFileRoute',
  'createRootRoute',
  'createRootRouteWithContext',
])

type Node = Record<string, any>

const owned = '\u0000'

function importsOf(code: string, fileName: string) {
  const { program } = parseSync(fileName, code)
  return (program.body as Array<Node>).filter(
    (statement) => statement.type === 'ImportDeclaration',
  )
}

function nameOf(node: Node) {
  return (node.type === 'Identifier' ? node.name : node.value) as string
}

/** What the imports of `code` bind, minus own-named router constructors. */
function bindingsOf(code: string, fileName: string) {
  const bindings = new Set<string>()
  for (const statement of importsOf(code, fileName)) {
    const source = statement.source.value as string
    const attributes = ((statement.attributes ?? []) as Array<Node>)
      .map((attribute) => `${nameOf(attribute.key)}: ${attribute.value.value}`)
      .sort()
    const from = `${source}${attributes.length ? ` with { ${attributes.join(', ')} }` : ''}`
    const specifiers = statement.specifiers as Array<Node>
    if (specifiers.length === 0) {
      bindings.add(`import ${from}`)
    }
    for (const specifier of specifiers) {
      const type =
        statement.importKind === 'type' || specifier.importKind === 'type'
          ? 'type '
          : ''
      const local = specifier.local.name as string
      if (specifier.type === 'ImportNamespaceSpecifier') {
        bindings.add(`${type}* as ${local} from ${from}`)
      } else if (specifier.type === 'ImportDefaultSpecifier') {
        bindings.add(`${type}default as ${local} from ${from}`)
      } else {
        const imported = nameOf(specifier.imported)
        if (
          !type &&
          local === imported &&
          constructors.has(imported) &&
          routerPackages.test(source)
        ) {
          continue
        }
        bindings.add(`${type}${imported} as ${local} from ${from}`)
      }
    }
  }
  return [...bindings].sort()
}

/**
 * `code` with owned spans marked, without import-only lines and the blank
 * lines next to them (J1.2 pins bytes outside imports, not blank lines).
 */
function unownedText(code: string, fileName: string) {
  const spans: Array<[number, number, string]> = importsOf(code, fileName).map(
    (statement) => [statement.start, statement.end, 'import'],
  )
  const call = routeCallSpansOf(code, fileName)
  spans.push([...call.callee, 'constructor'])
  if (call.id) {
    spans.push([...call.id, 'id'])
  }
  spans.sort((a, b) => a[0] - b[0])
  let text = ''
  let last = 0
  for (const [start, end, kind] of spans) {
    text += code.slice(last, start) + owned + (kind === 'import' ? '' : kind)
    last = end
  }
  text += code.slice(last)
  const lines = text.split(/(?<=\n|\r(?!\n))/)
  const blank = (line: string) => line.replaceAll(owned, '').trim() === ''
  let kept = ''
  for (let index = 0; index < lines.length; ) {
    if (!blank(lines[index]!)) {
      kept += lines[index++]
      continue
    }
    const start = index
    while (index < lines.length && blank(lines[index]!)) {
      index++
    }
    const run = lines.slice(start, index)
    if (start > 0 && !run.some((line) => line.includes(owned))) {
      kept += run.join('')
    }
  }
  return kept
}

export function expectOnlyOwnedEdits(
  before: string,
  after: string,
  fileName = 'route.tsx',
) {
  expect(
    unownedText(after, fileName),
    'the code outside the import statements the generator does not own',
  ).toBe(unownedText(before, fileName))
  expect(
    bindingsOf(after, fileName),
    'what the import statements bind (other than the route constructor)',
  ).toEqual(bindingsOf(before, fileName))
}
