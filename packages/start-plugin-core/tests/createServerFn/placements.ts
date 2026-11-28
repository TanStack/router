/**
 * Places a `createServerFn` can be written other than a top-level `const`
 * declarator. Each handler reads the server-only module (`db.inner()`; some
 * also hold the marker `MARK_INNER_HANDLER`, a fallback they never return).
 */
export interface Placement {
  name: string
  code: string
  /**
   * The server fn in the module of the placement's code: a JavaScript
   * expression with the module namespace as `module`.
   */
  read?: string
  /** The server fn is created inside a function. */
  nested?: boolean
  /**
   * The server fn initializes a variable declarator below the module top
   * level (in a function body, a switch case or a block).
   */
  declarator?: boolean
}

/** The import heads the placements are compiled under. */
export const placementHeads = {
  'createServerFn alone': {
    head: `import { createServerFn } from '@tanstack/react-start'\nimport { db } from './db.server'\n`,
    tail: '',
  },
  'another Start factory': {
    head: `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'\nimport { db } from './db.server'\n`,
    tail: `\nexport const serverOnly = createServerOnlyFn(() => db.top())`,
  },
}

export type PlacementHead = keyof typeof placementHeads

/** `code` of a placement under an import head. */
export function placementModule(head: PlacementHead, code: string) {
  const { head: imports, tail } = placementHeads[head]
  return `${imports}${code}${tail}`
}

export const placements: Array<Placement> = [
  {
    name: 'a function body',
    code: `export function make() {
  const inner = createServerFn().handler(async () => db.inner())
  return inner
}`,
    read: 'module.make()',
    nested: true,
    declarator: true,
  },
  {
    name: 'a function body next to a top-level server fn',
    code: `export const top = createServerFn().handler(async () => db.top())
export function make() {
  const inner = createServerFn().handler(async () => db.inner())
  return inner
}`,
    read: 'module.make()',
    nested: true,
    declarator: true,
  },
  {
    name: 'a switch case inside a function',
    code: `export function pick(kind: string) {
  switch (kind) {
    case 'a':
      const inner = createServerFn().handler(async () => db.inner())
      return inner
  }
}`,
    read: "module.pick('a')",
    nested: true,
    declarator: true,
  },
  {
    name: 'a function return value',
    code: `export function make() {
  return createServerFn().handler(async () => db.inner())
}`,
    read: 'module.make()',
    nested: true,
  },
  {
    // SPEC J4.6 ("other positions (…, block) likewise work or error
    // clearly").
    name: 'a block at the module top level',
    code: `export const registry: Array<unknown> = []
{
  const inner = createServerFn().handler(async () => db.inner())
  registry.push(inner)
}`,
    read: 'module.registry[0]',
    declarator: true,
  },
  {
    name: 'an object property',
    code: `export const api = { read: createServerFn().handler(async () => db.inner()) }`,
    read: 'module.api.read',
  },
  {
    name: 'a class field',
    code: `export class Api { read = createServerFn().handler(async () => db.inner()) }`,
    read: 'new module.Api().read',
  },
  {
    name: 'an anonymous default export',
    code: `export default createServerFn().handler(async () => db.inner())`,
    read: 'module.default',
  },
  {
    name: 'an assignment',
    code: `export let fn: unknown
fn = createServerFn().handler(async () => db.inner())`,
    read: 'module.fn',
  },
  {
    name: 'the handler of another server fn',
    code: `export const outer = createServerFn().handler(async () => {
  const inner = createServerFn().handler(async () => db.inner() ?? 'MARK_INNER_HANDLER')
  return await inner()
})`,
    read: 'module.outer',
    nested: true,
    declarator: true,
  },
  {
    name: 'a call argument',
    code: `export const registered: Array<unknown> = []
function register(fn: unknown) {
  registered.push(fn)
}
register(createServerFn().handler(async () => db.inner()))`,
    read: 'module.registered[0]',
  },
  {
    name: 'a JSX attribute',
    code: `export function Page() {
  return <form action={createServerFn().handler(async () => db.inner()) as any} />
}`,
    // The element the page renders (React's), its `action` prop.
    read: 'module.Page().props.action',
  },
  {
    name: 'a conditional initializer',
    code: `export const fn = Math.random() < 2 ? createServerFn().handler(async () => db.inner()) : null`,
    read: 'module.fn',
  },
  {
    name: 'an object destructuring declarator',
    code: `export const { fn } = { fn: createServerFn().handler(async () => db.inner()) }`,
    read: 'module.fn',
  },
  {
    name: 'an array destructuring declarator',
    code: `export const [fn] = [createServerFn().handler(async () => db.inner())]`,
    read: 'module.fn',
  },
]

/**
 * A server fn nested in a function whose handler reads a local of that
 * function (`id`): it cannot be hoisted as it is. The compiler either keeps
 * the complete RPC semantics safely (each `make(id)` instance calls a server
 * handler that sees its own `id`, and nothing leaks) or rejects it with a
 * clear error naming the capture (SPEC J4.6, §5.13).
 */
export const capturingPlacement: Placement = {
  name: 'a function body, with a handler reading a local of the function',
  code: `export function make(id: string) {
  const inner = createServerFn().handler(async () => db.inner(id) ?? 'MARK_INNER_HANDLER')
  return inner
}`,
  nested: true,
  declarator: true,
}
