/** A `createServerFn` placement other than a top-level `const`; each handler reads `db.inner()`. */
export interface Placement {
  name: string
  code: string
  /** The server fn, an expression of `module`. */
  read?: string
  nested?: boolean
  /** Initializes a declarator below the top level. */
  declarator?: boolean
}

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
    // SPEC J4.6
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

/** SPEC J4.6, §5.13: a nested server fn reading its function's `id`: kept safely per `make(id)` or rejected naming the capture. */
export const capturingPlacement: Placement = {
  name: 'a function body, with a handler reading a local of the function',
  code: `export function make(id: string) {
  const inner = createServerFn().handler(async () => db.inner(id) ?? 'MARK_INNER_HANDLER')
  return inner
}`,
  nested: true,
  declarator: true,
}
