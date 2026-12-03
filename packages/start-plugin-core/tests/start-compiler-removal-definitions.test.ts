import { beforeAll, describe, test } from 'vitest'
import { closeAfterAll } from './file-end'
import { createStartHost } from './regression-helpers'
import { DB, SF, SO, checkRow } from './removal-cases'
import type { StartHost } from './start-host'
import type { Row } from './removal-cases'

// SPEC G16 below the top level: a definition leaves by its grammar slot or is emptied in place; a self-read
// stays. Rows and checks: `./removal-cases`.

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)
const check = (row: Row) => checkRow(host, row)

// a removed-read parameter's default becomes `void 0` (a literal stays), so `length` and positions hold; a body
// redeclaration or a TS parameter property keeps it
describe('a plain parameter', () => {
  test.each<Row>([
    {
      name: 'a default that calls server code leaves; length unchanged',
      code: `${DB}export function make(db = getServerDb()) { return createServerOnlyFn(() => db.query()) }
export const run = () => [make.length, typeof make()]
`,
      expected: { value: [0, 'function'] },
      gone: true,
    },
    {
      name: 'a default after a required parameter leaves',
      code: `${DB}export const make = (a: number, db = getServerDb()) => createServerOnlyFn(() => [a, db.query()])
export const run = () => [make.length, typeof make(1)]
`,
      expected: { value: [1, 'function'] },
      gone: true,
    },
    {
      name: 'literal defaults stay beside one that leaves',
      code: `${DB}export function make(label = 'x', n = 1, db = getServerDb()) { return createServerOnlyFn(() => [label, n, db]) }
export const run = () => make.length
`,
      expected: { value: 0 },
      gone: true,
    },
    {
      name: "a method's parameter default leaves",
      code: `${DB}export const api = { make(db = getServerDb()) { return createServerOnlyFn(() => db) } }
export const run = () => api.make.length
`,
      expected: { value: 0 },
      gone: true,
    },
    {
      name: 'a default behind a type assertion naming server code leaves',
      code: `${DB}const db = getServerDb()
export function make(x = null as unknown as typeof db) { return createServerOnlyFn(() => [x, db]) }
export const run = () => make.length
`,
      expected: { value: 0 },
      gone: true,
    },
    {
      name: 'a default only erased code reads through a closure leaves',
      code: `${DB}function configure(options = getServerDb(), audit = () => options) {
  const serverAudit = createServerOnlyFn(() => audit())
  return 1
}
export const run = () => [configure.length, configure()]
`,
      expected: { value: [0, 1] },
      gone: true,
    },
    {
      name: 'a default kept code reads stays',
      code: `${DB}export function make(db = getServerDb()) { return [typeof db, createServerOnlyFn(() => db.query())] }
export const run = () => make()[0]
`,
      expected: { value: 'object' },
    },
    {
      name: "a parameter property's default stays (the class reads it)",
      code: `${DB}export class Repo {
  q: unknown
  constructor(private db = getServerDb()) { this.q = createServerOnlyFn(() => db.query()) }
  kind() { return typeof this.db }
}
export const run = () => new Repo().kind()
`,
      expected: { value: 'object' },
    },
    {
      name: 'a default that reads its own parameter stays and throws',
      code: `${SO}import { getServerVal } from './db.server'
export function make(a = a) { return createServerOnlyFn(() => [a, getServerVal()]) }
export const run = () => { try { make() } catch (e) { return (e as Error).name } }
`,
      expected: { value: 'ReferenceError' },
      gone: true,
    },
    {
      name: 'a parameter the body declares again with var keeps its default',
      code: `${SO}function readOptions() { return { locale: 'fr' } }
function configure(options = readOptions(), audit = () => options) {
  var options: { locale: string }
  const serverAudit = createServerOnlyFn(() => audit())
  return options.locale
}
export const run = () => configure()
`,
      expected: { value: 'fr' },
    },
    {
      name: 'a pattern parameter leaf the body declares again keeps its default',
      code: `${SO}function readOptions() { return { locale: 'fr' } }
function configure({ locale } = readOptions(), audit = () => locale) {
  var locale: string
  const serverAudit = createServerOnlyFn(() => audit())
  return locale
}
export const run = () => configure()
`,
      expected: { value: 'fr' },
    },
  ])('$name', check)
})

// a binding only removed code read leaves; a dead position beside a kept rest is emptied, an emptied pattern's
// default becomes `{}` / `[]` so destructuring still throws where the source does
describe('destructuring patterns', () => {
  test.each<Row>([
    {
      name: 'a top-level leaf merged with a type-only namespace leaves',
      code: `${SO}import { getServerObj } from './db.server'
namespace x { export type T = number }
const { x = getServerObj(), y } = { y: 1 } as { x?: unknown; y: number }
export const keep = y
export const fn = createServerOnlyFn(() => x)
export const run = () => keep
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a never-read sibling leaves with its declarator',
      code: `${SO}import { getServerObj } from './db.server'
export function run() {
  const { unused, secret } = getServerObj()
  const f = createServerOnlyFn(() => secret)
  return 1
}
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a never-read sibling of a local leaves with its declarator',
      code: `${SO}import { getServerObj } from './db.server'
export function run() {
  const { unused, secret } = getServerObj()
  const f = createServerOnlyFn(() => secret)
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a sibling only a type names leaves with its declarator',
      code: `${SO}import { getServerObj } from './db.server'
export function run() {
  const { unused, secret } = getServerObj()
  type U = typeof unused
  const f = createServerOnlyFn(() => secret as U)
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a never-read object rest element keeps its copy',
      code: `${SO}import { getServerObj } from './db.server'
export function run() {
  let n = 0
  const { x, ...unused } = { get g() { return ++n }, x: getServerObj() } as any
  const f = createServerOnlyFn(() => x)
  return n
}
`,
      expected: { value: 1 },
    },
    {
      name: 'a never-read array rest element keeps draining the iterator',
      code: `${SO}import { getServerObj } from './db.server'
export function run() {
  let n = 0
  function* seq() { n++; yield getServerObj(); n++; yield 2; n++ }
  const [x, ...unused] = seq()
  const f = createServerOnlyFn(() => x)
  return n
}
`,
      expected: { value: 3 },
    },
    {
      name: "a sibling's default with an effect still runs",
      code: `${SO}import { record, steps, getters } from './record'
import { getServerDefault } from './db.server'
export function run() {
  let n = 0
  const { unused = ++n, x = getServerDefault() } = {} as any
  const f = createServerOnlyFn(() => x)
  return [n, typeof f]
}
`,
      expected: { value: [1, 'function'] },
      gone: true,
    },
    {
      name: "a top-level sibling's default with an effect still runs",
      code: `${SF}import { record, steps, getters } from './record'
import { getServerDefault } from './db.server'
const { unused = record('unused-default'), x = getServerDefault() } = {} as any
export const fn = createServerFn().handler(async () => x)
export const run = () => 1
`,
      expected: { value: 1, calls: ['unused-default'] },
      gone: true,
    },
    {
      name: 'a sibling pattern that binds nothing still throws on a missing value',
      code: `${SO}import { getServerDefault } from './db.server'
function take(cfg: any) {
  const { must: {}, srv = getServerDefault() } = cfg
  return typeof createServerOnlyFn(() => srv)
}
export function run() {
  const out: Array<any> = [take({ must: {} })]
  try { out.push(take({})) } catch (e: any) { out.push(e.name) }
  return out
}
`,
      expected: { value: ['function', 'TypeError'] },
      gone: true,
    },
    {
      name: 'a dead nested position of a pattern that stays leaves',
      code: `${SO}import { getServerVal } from './db.server'
export function run() {
  const { a: { x }, b } = { a: { x: 1 }, b: 2 } as any
  const f = createServerOnlyFn(() => [x, getServerVal()])
  return b
}
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: "an emptied position beside a rest element keeps the rest's keys",
      code: `${SO}import { getServerVal } from './db.server'
export function run() {
  const { n: { x } = { x: 1 }, ...r } = { k: 2 } as any
  const f = createServerOnlyFn(() => [x, getServerVal()])
  return r
}
`,
      expected: { value: { k: 2 } },
      gone: true,
    },
    {
      name: 'a dead literal default leaves no field in the client',
      code: `${SO}export function run() {
  const { db: { token } = { token: 'SERVER_PAYLOAD_CHECK' }, theme } = { theme: 'dark' } as any
  const f = createServerOnlyFn(() => token)
  return theme
}
`,
      expected: { value: 'dark' },
      absent: 'SERVER_PAYLOAD_CHECK',
    },
    {
      name: 'a dead literal default beside a rest element leaves no field in the client',
      code: `${SO}export function run() {
  const { db: { token } = { token: 'SERVER_PAYLOAD_CHECK' }, ...rest } = { theme: 'dark' } as any
  const f = createServerOnlyFn(() => token)
  return rest
}
`,
      expected: { value: { theme: 'dark' } },
      absent: 'SERVER_PAYLOAD_CHECK',
    },
    {
      name: 'a dead literal parameter default leaves no field in the client',
      code: `${SO}function inner({ token } = { token: 'SERVER_PAYLOAD_CHECK' }) { return createServerOnlyFn(() => token) }
export const run = () => [inner.length, typeof inner()]
`,
      expected: { value: [0, 'function'] },
      absent: 'SERVER_PAYLOAD_CHECK',
    },
    {
      name: 'repeated keys beside a rest element',
      code: `${SO}export function run() {
  const { a: [x], a: { y }, ...rest } = { a: [], k: 2 } as any
  const f = createServerOnlyFn(() => [x, y])
  return rest
}
`,
      expected: { value: { k: 2 } },
    },
    {
      name: 'repeated __proto__ keys beside a rest element',
      code: `${SO}export function run() {
  const { __proto__: a, __proto__: b, ...rest } = { k: 2 } as any
  const f = createServerOnlyFn(() => [a, b])
  return rest
}
`,
      expected: { value: { k: 2 } },
    },
    {
      name: 'a server default beside a rest element: missing, present and null values',
      code: `${SO}import { getServerDefault } from './db.server'
function take(cfg: any) {
  const { n: { x } = getServerDefault(), ...rest } = cfg
  const f = createServerOnlyFn(() => x)
  return [Object.keys(rest), typeof f]
}
export function run() {
  const out: Array<any> = [take({ k: 1 }), take({ n: { x: 1 }, k: 2 })]
  try { take({ n: null, k: 3 }) } catch (e: any) { out.push(e.name) }
  return out
}
`,
      expected: {
        value: [[['k'], 'function'], [['k'], 'function'], 'TypeError'],
      },
      gone: true,
    },
    {
      name: "an array pattern's server default beside a rest element",
      code: `${SO}import { getServerDefault } from './db.server'
function take(cfg: any) {
  const { n: [a, b] = [getServerDefault()] as any, ...rest } = cfg
  const f = createServerOnlyFn(() => [a, b])
  return [Object.keys(rest), typeof f]
}
export function run() {
  const out: Array<any> = [take({ k: 1 }), take({ n: [1, 2], k: 2 })]
  try { take({ n: 5 }) } catch (e: any) { out.push(e.name) }
  return out
}
`,
      expected: {
        value: [[['k'], 'function'], [['k'], 'function'], 'TypeError'],
      },
      gone: true,
    },
    {
      name: 'a server default inside an array rest element: the iterator steps as before',
      code: `${SO}import { record, steps, getters } from './record'
import { getServerDefault } from './db.server'
export function run() {
  const it = steps(3)
  const [first, ...[second = getServerDefault(), third]] = it
  const f = createServerOnlyFn(() => [second, third])
  return [first, typeof f]
}
`,
      expected: {
        value: [0, 'function'],
        calls: ['next', 'next', 'next', 'next'],
      },
      gone: true,
    },
    {
      name: 'a parameter pattern and its default, both reading server code',
      code: `${SO}import { getServerDefault } from './db.server'
export function Comp({ a = getServerDefault() } = getServerDefault()) {
  return createServerOnlyFn(() => a)
}
export const run = () => [Comp.length, typeof Comp(), typeof Comp({})]
`,
      expected: { value: [0, 'function', 'function'] },
      gone: true,
    },
    {
      name: 'an array parameter pattern and its default, both reading server code',
      code: `${SO}import { getServerDefault } from './db.server'
export function Comp([a = getServerDefault(), b] = [getServerDefault()] as any) {
  return createServerOnlyFn(() => [a, b])
}
export const run = () => [Comp.length, typeof Comp(), typeof Comp([1])]
`,
      expected: { value: [0, 'function', 'function'] },
      gone: true,
    },
    {
      name: "a for\u2026of head's server default",
      code: `${SO}import { getServerDefault } from './db.server'
export function run() {
  const out: Array<any> = []
  for (const { a = getServerDefault(), b } of [{ b: 1 }, { b: 2 }] as Array<any>) {
    out.push(b, typeof createServerOnlyFn(() => a))
  }
  return out
}
`,
      expected: { value: [1, 'function', 2, 'function'] },
      gone: true,
    },
    {
      name: "a catch parameter's server default beside a rest element",
      code: `${SO}import { getServerDefault } from './db.server'
export function run() {
  try { throw { code: 1, extra: 2 } } catch ({ detail: { d } = getServerDefault() as any, ...rest }) {
    const f = createServerOnlyFn(() => d)
    return [Object.keys(rest as any), typeof f]
  }
}
`,
      expected: { value: [['code', 'extra'], 'function'] },
      gone: true,
    },
  ])('$name', check)
})

// a declaration reading its own binding before it has a value throws: it stays (direct reads only: KNOWN-BUGS)
describe('self-reads', () => {
  test.each<Row>([
    ...(
      [
        [
          'the default of an enclosing pattern reading a leaf throws',
          '{ a: { x } = x }',
          'x',
        ],
        [
          'the default of an enclosing array pattern reading a leaf throws',
          '{ a: [b] = [b] }',
          'b',
        ],
        ['a self-reading first sibling throws', '{ a = a, b = 1 }', '[a, b]'],
        ['a self-reading last sibling throws', '{ b = 1, a = a }', '[a, b]'],
        ['a sibling reading a later one throws', '{ a = b, b = 1 }', '[a, b]'],
      ] as const
    ).map(
      ([name, pattern, read]): Row => ({
        name,
        code: `${SO}export function run() {
  const ${pattern} = {} as any
  const f = createServerOnlyFn(() => ${read})
  return 4
}
`,
        expected: { throws: 'ReferenceError' },
      }),
    ),
    {
      name: "a parameter's enclosing default reading a leaf throws",
      code: `${SO}function inner({ a: { b } = { b } }: any) { return createServerOnlyFn(() => b) }
export const run = () => { inner({}); return 4 }
`,
      expected: { throws: 'ReferenceError' },
    },
    {
      name: 'a class extending itself throws',
      code: `${SO}
export function run() {
  let reached = false
  try {
    class X extends (X as any) {}
    const f = createServerOnlyFn(() => X)
    reached = true
    void f
  } catch (e: any) { return [reached, e.name] }
  return [reached, 'none']
}
`,
      expected: { value: [false, 'ReferenceError'] },
    },
    {
      name: 'a later sibling reading an earlier one is no self-read',
      code: `${DB}export function run() {
  const { a: { x = getServerDb(), y = x } = {} as any, k } = { k: 4 } as any
  const f = createServerOnlyFn(() => [x, y])
  return k
}
`,
      expected: { value: 4 },
      gone: true,
    },
    {
      name: 'an async function reading its own handle leaves',
      code: `${DB}const jobs = new Set<unknown>()
const job = (async () => { await getServerDb(); jobs.delete(job) })()
export const f = createServerOnlyFn(() => job)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a recursive arrow function leaves',
      code: `${DB}export function run() {
  const walk = (n: number): number => (n === 0 ? getServerDb().query().length : walk(n - 1))
  const f = createServerOnlyFn(() => walk(3))
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
  ])('$name', check)
})

// A function's locals, a block's declarations and the helpers of a removed
// helper leave with the code that alone read them.
describe('definitions below the top level', () => {
  test.each<Row>([
    {
      name: 'a loop head whose declarators only erased code reads',
      code: `${SO}import { getServerVal } from './db.server'
export function run() {
  let n = 0
  for (let i = getServerVal(), j = 0; n < 2; n++) {
    createServerOnlyFn(() => [i, j])
  }
  return n
}
`,
      expected: { value: 2 },
      gone: true,
    },
    // a parameter pattern losing every property keeps its type annotation and
    // trailing comma
    {
      name: 'a parameter pattern with an annotation and a trailing comma',
      code: `${SO}import { getServerVal } from './db.server'
interface Props { a?: unknown; b?: unknown }
export function f({ a = getServerVal(), b = 'y', }: Props) {
  return createServerOnlyFn(() => [a, b])
}
export const run = () => [f.length, typeof f({})]
`,
      expected: { value: [1, 'function'] },
      gone: true,
    },
    // they go whatever their evaluation does
    {
      name: 'a local function and a class with a static initialiser',
      code: `${SO}import { getServerVal } from './db.server'
export function run() {
  function helper() { return 1 }
  class WithStatic { static x = getServerVal() }
  const fn = createServerOnlyFn(() => helper() + String(new WithStatic()))
  return typeof fn
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: "a block's const a hoisted var's method reads",
      code: `${SF}import { getServerDb } from './db.server'
{
  const db = getServerDb()
  var get = { run() { return db.query() } }
}
export const fn = createServerFn().handler(async () => get.run())
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a var hoisted out of a catch block',
      code: `${SF}import { getServerDb } from './db.server'
try { JSON.parse('{}') } catch (e) { var db = getServerDb() }
export const fn = createServerFn().handler(async () => db)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "a sibling's effectful default inside a removed local helper",
      code: `${SO}import { record, steps, getters } from './record'
import { getServerObj } from './db.server'
export function run() {
  function helper() {
    const { unused = record('never'), s } = getServerObj() as any
    return createServerOnlyFn(() => s)
  }
  const f = createServerOnlyFn(() => helper())
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a parameter pattern of a removed local helper',
      code: `${SO}import { getServerDefault } from './db.server'
export function run() {
  function helper({ a = getServerDefault(), b }: any = {}) {
    return [createServerOnlyFn(() => a), b]
  }
  const f = createServerOnlyFn(() => helper())
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
  ])('$name', check)
})

// statement slots, parameter kinds, commented comma lists, `using` (stays), namespace members
describe('more slots and shapes', () => {
  test.each<Row>([
    {
      name: 'a using in a block stays and disposes',
      code: `${SO}import { record, calls } from './record'
const res = { [Symbol.dispose]() { record('disposed') } }
export function run() {
  { using r = res; const fn = createServerOnlyFn(() => r) }
  return calls.length
}
`,
      expected: { value: 1, calls: ['disposed'] },
    },
    {
      name: 'a using only erased code reads stays',
      code: `${DB}import { record, calls } from './record'
export function g() { { using r = { [Symbol.dispose]() { record('dispose') }, db: getServerDb() }; const f = createServerOnlyFn(() => r.db) } return calls.length }
export const run = () => g()
`,
      expected: { value: 1, calls: ['dispose'] },
    },
    {
      name: 'the bodies of an if and its else',
      code: `${SO}import { getServerDb, getServerVal } from './db.server'
export function g(c: boolean) { if (c) var x = getServerDb(); else var y = getServerVal(); const f = createServerOnlyFn(() => [x, y]); return typeof f }
export const run = () => [g(true), g(false)]
`,
      expected: { value: ['function', 'function'] },
      gone: true,
    },
    {
      name: 'a do body without semicolons',
      code: `${DB}export function g() { let n = 0
  do var x = getServerDb()
  while (n++ < 1)
  const f = createServerOnlyFn(() => x); return n }
export const run = () => g()
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a for initialiser whose declarators all leave',
      code: `${DB}import { record } from './record'
export function g() { let s = 0; for (let db = getServerDb(); s < 2; ) { s++; record('f' + typeof createServerOnlyFn(() => db)) } return s }
export const run = () => g()
`,
      expected: { value: 2, calls: ['ffunction', 'ffunction'] },
      gone: true,
    },
    {
      name: 'a case body',
      code: `${DB}export function g(n: number) { switch (n) { case 1: const db = getServerDb(); return typeof createServerOnlyFn(() => db); default: return 'd' } }
export const run = () => [g(1), g(2)]
`,
      expected: { value: ['function', 'd'] },
      gone: true,
    },
    {
      name: 'a class static block',
      code: `${DB}export class K { static f: unknown; static { const db = getServerDb(); K.f = createServerOnlyFn(() => db) } }
export const run = () => typeof K.f
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: "a catch parameter's default",
      code: `${DB}export function g() { try { throw { message: 'm' } } catch ({ message, extra = getServerDb() }: any) { return [message, typeof createServerOnlyFn(() => extra)] } }
export const run = () => g()
`,
      expected: { value: ['m', 'function'] },
      gone: true,
    },
    {
      name: "a catch parameter's nested default",
      code: `${SO}import { getServerObj } from './db.server'
export function g() { try { throw {} } catch ({ a: { b } = getServerObj() }: any) { return typeof createServerOnlyFn(() => b) } }
export const run = () => g()
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'an array hole after an elision steps the iterator as before',
      code: `${DB}import { calls, steps } from './record'
export function g() { const [, b, c = getServerDb()] = steps(5) as any; return [b, typeof createServerOnlyFn(() => c)] }
export const run = () => [g(), calls]
`,
      expected: {
        value: [
          [1, 'function'],
          ['next', 'next', 'next', 'return'],
        ],
        calls: ['next', 'next', 'next', 'return'],
      },
      gone: true,
    },
    {
      name: 'declarators separated by comments',
      code: `${DB}export function g() {
  let a = 1, // first
    b = getServerDb(), /* second */
    c = 3
  return [a, c, typeof createServerOnlyFn(() => b)]
}
export const run = () => g()
`,
      expected: { value: [1, 3, 'function'] },
      gone: true,
    },
    {
      name: 'typed and definite declarators',
      code: `${DB}export function g() { let a!: number, b: ReturnType<typeof getServerDb> = getServerDb(), c: number = 2; a = 1; return [a, c, typeof createServerOnlyFn(() => b)] }
export const run = () => g()
`,
      expected: { value: [1, 2, 'function'] },
      gone: true,
    },
    {
      name: 'a var declared by a for-of head and a statement',
      code: `${SO}import { getServerVal } from './db.server'
export function g() { for (var x of [1]) {} var x: any = getServerVal(); return [typeof createServerOnlyFn(() => x)] }
export const run = () => g()
`,
      expected: { value: ['function'] },
      gone: true,
    },
    {
      name: 'required, default, optional and pattern parameters: length unchanged',
      code: `${DB}export function g(a: number, b = getServerDb(), c?: number) { return typeof createServerOnlyFn(() => b) }
export const run = () => [g.length, g(1)]
`,
      expected: { value: [1, 'function'] },
      gone: true,
    },
    {
      name: "a constructor's parameter default",
      code: `${DB}export class K { f: unknown; constructor(db = getServerDb()) { this.f = createServerOnlyFn(() => db) } }
export const run = () => [K.length, typeof new K().f]
`,
      expected: { value: [0, 'function'] },
      gone: true,
    },
    {
      name: "an export default function's parameter default",
      code: `${DB}export default function (db = getServerDb()) { return typeof createServerOnlyFn(() => db) }
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "an async arrow's parameter pattern",
      code: `${SO}import { getServerObj } from './db.server'
export const g = async ({ secret }: any = getServerObj()) => typeof createServerOnlyFn(() => secret)
export const run = () => g.length
`,
      expected: { value: 0 },
      gone: true,
    },
    {
      name: 'a pattern parameter default after a required one',
      code: `${SO}import { getServerObj } from './db.server'
export function g(a: number, { secret }: any = getServerObj(), c?: number) { return [a, typeof createServerOnlyFn(() => secret)] }
export const run = () => [g.length, g(1)]
`,
      expected: { value: [1, [1, 'function']] },
      gone: true,
    },
    {
      name: 'a parameter default that is a function',
      code: `${DB}export function g(cb = () => { const db = getServerDb(); return db }) { return typeof createServerOnlyFn(() => cb()) }
export const run = () => [g.length, g()]
`,
      expected: { value: [0, 'function'] },
      gone: true,
    },
    {
      name: "a rest parameter's array pattern default",
      code: `${DB}export function g(...[a = getServerDb()]: any[]) { return typeof createServerOnlyFn(() => a) }
export const run = () => [g.length, g()]
`,
      expected: { value: [0, 'function'] },
      gone: true,
    },
    {
      name: "a rest parameter's object pattern default",
      code: `${DB}export function g(...{ length, 0: first = getServerDb() }: any) { return [length, typeof createServerOnlyFn(() => first)] }
export const run = () => [g.length, g()]
`,
      expected: { value: [0, [0, 'function']] },
      gone: true,
    },
    {
      name: "a namespace's exported declarators stay",
      code: `${DB}export namespace C { export const a = 1, b = getServerDb(); export const f = createServerOnlyFn(() => b.query()) }
export const run = () => [C.a, typeof C.b]
`,
      expected: { value: [1, 'object'] },
    },
    {
      name: "a namespace's exported function loses its parameter default, its exported declarators stay",
      code: `${DB}export namespace C { export const a = 1, b = getServerDb(); export function h(db = b) { return typeof createServerOnlyFn(() => db) } }
export const run = () => [C.h.length, C.h(), typeof C.b]
`,
      expected: { value: [0, 'function', 'object'] },
    },
    {
      name: "a namespace's private pattern member leaves",
      code: `${SO}import { getServerObj } from './db.server'
export namespace C { const { secret, unused } = getServerObj(); export const f = createServerOnlyFn(() => secret); export const k = 1 }
export const run = () => C.k
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a default reading a later sibling throws',
      code: `${SO}import { getServerVal } from './db.server'
export function g() { const { a = b, b } = { b: getServerVal() } as any; const f = createServerOnlyFn(() => [a, b]); return 1 }
export const run = () => { try { return g() } catch (e) { return (e as Error).name } }
`,
      expected: { value: 'ReferenceError' },
    },
    {
      name: 'a function behind satisfies is no self-read',
      code: `${SO}import { getServerVal } from './db.server'
export function g() { const h = ((n: number): unknown => n ? h(n - 1) : getServerVal()) satisfies Function; const f = createServerOnlyFn(() => h(1)); return 1 }
export const run = () => g()
`,
      expected: { value: 1 },
      gone: true,
    },
  ])('$name', check)
})

// A claim's owner exists for its place: a `<Hydrate>` boundary in code
// nothing that stays reaches keeps nothing on the client.
describe('a claim in code nothing reaches', () => {
  const HY = `${SO}import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { getServerDb } from './db.server'
`
  test.each<Row>([
    {
      name: 'a boundary in a top-level function only erased code calls',
      code: `${HY}const { a = getServerDb(), b } = (globalThis as any).claimCfg ?? { b: 'b' }
function DeadHelper() { return <Hydrate when={load()}><span>{a}</span></Hydrate> }
const fn = createServerOnlyFn(() => DeadHelper())
export const run = () => [b, typeof fn]
`,
      expected: { value: ['b', 'function'] },
      gone: true,
    },
    {
      name: 'a boundary in a local function only erased code calls',
      code: `${HY}const { a = getServerDb(), b } = (globalThis as any).claimCfg ?? { b: 'b' }
export function Page() {
  const dead = () => <Hydrate when={load()}><span>{a}</span></Hydrate>
  return createServerOnlyFn(() => dead())
}
export const run = () => [b, typeof Page()]
`,
      expected: { value: ['b', 'function'] },
      gone: true,
    },
    {
      name: 'a boundary in local functions calling each other only erased code calls',
      code: `${HY}export function Page() {
  const dead = (): any => <Hydrate when={load()}>{dead2()}</Hydrate>
  const dead2 = (): any => (getServerDb(), dead())
  return createServerOnlyFn(() => dead())
}
export const run = () => typeof Page()
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a boundary rendering its own function only erased code calls',
      code: `${HY}const { a = getServerDb(), b } = (globalThis as any).claimCfg ?? { b: 'b' }
function Dead(): any { return <Hydrate when={load()}><span>{a}</span><Dead /></Hydrate> }
const fn = createServerOnlyFn(() => Dead())
export const run = () => [b, typeof fn]
`,
      expected: { value: ['b', 'function'] },
      gone: true,
    },
  ])('$name', check)
})
