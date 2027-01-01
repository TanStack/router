import { beforeAll, describe, test } from 'vitest'
import { closeAfterAll } from './file-end'
import { createStartHost } from './regression-helpers'
import { DB, SO, checkRow } from './removal-cases'
import type { StartHost } from './start-host'
import type { Row } from './removal-cases'

// SPEC G16: what a type the client erases names. Rows and checks: `./removal-cases`.

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)
const check = (row: Row) => checkRow(host, row)

const READY = `${DB}const seen: Array<string> = []
const db = getServerDb()
const registered = seen.push('ready')
`

// A reference names the declarations of its space: a read or `typeof` names
// the value, a type position the type declarations, and a type the client
// erases names what its text names. A value only the type of the same name
// was used for stays where nothing else changed.
describe('a name that is a value and a type', () => {
  test.each<Row>([
    {
      name: 'a type use follows the type of the name to the value its typeof names',
      code: `${DB}export function run() {
  const db = getServerDb()
  type Foo = typeof db
  const Foo = 1
  const f = createServerOnlyFn(() => null as unknown as Foo)
  return 1
}
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a schema and the type inferred from it',
      code: `${DB}const User = getServerDb()
type User = typeof User
export const f = createServerOnlyFn((): User => User)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an interface and a class of one name',
      code: `${DB}export function run() {
  interface Foo { extra: number }
  class Foo { db = getServerDb() }
  const f = createServerOnlyFn(() => null as unknown as Foo)
  return 1
}
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "a type export chain to a shared name keeps the value's registration",
      code: `${SO}const registrations: Array<string> = []
const Shape = registrations.push('registered')
type Shape = { ok: boolean }
type Alias = Shape
export type Result = Alias
export const f = createServerOnlyFn(() => 1)
export const run = () => registrations.length
`,
      expected: { value: 1 },
    },
    {
      // (KNOWN-BUGS) `db` leaves, the unread `const Foo` stays and registers
      name: 'a binding nothing reads stays beside a type of its name erased code names',
      code: `${DB}import { record, calls } from './record'
const db = getServerDb()
type Foo = typeof db
const Foo = record('reg')
export const fn = createServerOnlyFn((x: Foo) => x)
export const run = () => calls.length
`,
      expected: { value: 1, calls: ['reg'] },
      gone: true,
    },
    {
      name: 'a value use does not follow the type of the same name',
      code: `${SO}const log: Array<string> = []
const privateHandle = log.push('handle')
const Shape = 1
type Shape = typeof privateHandle
export const f = createServerOnlyFn(() => Shape)
export const run = () => log.length
`,
      expected: { value: 1 },
    },
    {
      name: 'a local class named through an alias by erased code',
      code: `${DB}export function run() {
  class Repo { q = getServerDb() }
  type R = InstanceType<typeof Repo>
  const f = createServerOnlyFn(() => null as unknown as R)
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a top-level alias of a top-level value, used locally',
      code: `${SO}import { createServerClient } from './db.server'
const serverClient = createServerClient()
type Client = typeof serverClient
export function run() {
  type Local = { c: Client }
  const f = createServerOnlyFn(() => null as unknown as Local)
  return typeof f
}
`,
      expected: { value: 'function' },
      gone: true,
    },
  ])('$name', check)
})
// A type export (`export type X = …`, `export interface`, `export type { X }`,
// `export { type X }`) is no JavaScript: what only it names was used by the
// source and leaves. So is an overload signature, a bodyless member or an
// ambient declaration, wherever it stands and however it is exported; code
// that reads the value keeps it.
describe('type exports', () => {
  test.each<Row>([
    // a `run` reading `sv` gives 'object' and keeps it; every other row frees `./db.server`
    ...(
      [
        [
          'an exported alias chain',
          'type LocalAlias = typeof sv\nexport type Exported = LocalAlias',
        ],
        [
          'an export type specifier',
          'type LocalAlias = typeof sv\nexport type { LocalAlias }',
        ],
        [
          'an exported interface chain',
          'interface Shape { v: typeof sv }\nexport type Exported = Shape',
        ],
        [
          'an export default interface',
          'export default interface Shape { v: typeof sv }',
        ],
        [
          'an export specifier of a local type',
          'type LocalAlias = typeof sv\nexport { LocalAlias }',
        ],
        [
          'an export default of a type alias',
          'type LocalAlias = typeof sv\nexport default LocalAlias',
        ],
        [
          'an export default of an interface',
          'interface Shape { v: typeof sv }\nexport default Shape',
        ],
        [
          'an exported overload signature',
          'export function pick(x: typeof sv): number\nexport function pick(x: unknown) { return 1 }',
          'pick(null)',
        ],
        [
          'a default-exported overload signature',
          'export default function pick(x: typeof sv): number\nexport default function pick(x: unknown) { return 1 }',
          'pick(null)',
        ],
        [
          'an overload signature of a function exported by an export specifier',
          'function pick(x: typeof sv): number\nfunction pick(x: unknown) { return 1 }\nexport { pick }',
          'pick(null)',
        ],
        [
          'an overload signature of a function exported by export default of its name',
          'function pick(x: typeof sv): number\nfunction pick(x: unknown) { return 1 }\nexport default pick',
          'pick(null)',
        ],
        [
          'an overload signature of a function exported by no export',
          'function pick(x: typeof sv): number\nfunction pick(x: unknown) { return 1 }',
          'pick(null)',
        ],
        [
          'an overload signature of an anonymous default-exported function',
          'export default function (x: typeof sv): number\nexport default function (x: unknown) { return 1 }',
        ],
        ...[
          [
            'a method overload signature',
            'export class K { m(x: typeof sv): number; m(x: unknown) { return 1 } }',
            'new K().m(null)',
          ],
          [
            'an abstract method',
            'export abstract class A { abstract m(x: typeof sv): number }\nclass B extends A { m() { return 1 } }',
            'new B().m(null)',
          ],
          [
            'an abstract method without parameters',
            'export abstract class A { abstract m(): typeof sv }\nclass B extends A { m() { return null as any } }',
            '(new B().m(), 1)',
          ],
          [
            'an abstract property',
            'export abstract class A { abstract p: typeof sv }\nclass B extends A { p = null as any }',
            '(new B(), 1)',
          ],
          [
            'an index signature of a class',
            'export class K { [k: string]: typeof sv }',
            '(new K(), 1)',
          ],
          [
            'a declare field',
            'export class K { declare p: typeof sv }',
            '(new K(), 1)',
          ],
          [
            'a type export of an exported namespace with runtime content',
            'export namespace N { export const a = 1; export type T = typeof sv }',
            'N.a',
          ],
          [
            'a reopened exported namespace of types',
            'export namespace N { export const a = 1 }\nexport namespace N { export type T = typeof sv }',
            'N.a',
          ],
          [
            'a reopened namespace exported by a specifier',
            'namespace N { export const a = 1 }\nnamespace N { export type T = typeof sv }\nexport { N }',
            'N.a',
          ],
          [
            'a namespace exported as the default',
            'namespace N { export const a = 1; export type T = typeof sv }\nexport default N',
            'N.a',
          ],
          [
            'a dotted exported namespace',
            'export namespace A.B { export const a = 1; export type T = typeof sv }',
            'A.B.a',
          ],
          [
            "a namespace's type export naming a block-local alias",
            'export namespace N { export const a = 1; type L = typeof sv; export type T = L }',
            'N.a',
          ],
          [
            'a method signature naming a function-local alias',
            'export function factory() { type Local = typeof sv; class K { m(x: Local): void; m(x: unknown) {} } return K }',
            '(factory(), 1)',
          ],
          // `export { x }` / `export default x` of an ambient name
          [
            'an export specifier of a declare const',
            'declare const x: typeof sv\nexport { x }',
            '1',
          ],
          [
            'an export specifier of a declare function',
            'declare function g(x: typeof sv): void\nexport { g }',
            '1',
          ],
          [
            'an export default of a declare class',
            'declare class C { m(): typeof sv }\nexport default C',
            '1',
          ],
          [
            'an exported declare function',
            'export declare function d(x: typeof sv): void',
            '1',
          ],
        ].map(([name, decl, run]) => [
          `${name} naming a value in a type`,
          decl,
          run,
        ]),
        [
          'a method body that reads the value keeps it',
          'export class K { m(x: typeof sv): string; m(x: unknown) { return typeof sv } }',
          'new K().m(null)',
          'object',
        ],
        [
          'a dotted exported namespace holding the value keeps it',
          'export namespace A.B { export const a = sv }',
          'typeof A.B.a',
          'object',
        ],
        [
          'a three-segment exported namespace drops what only its type export names',
          'export namespace A.B.C { export const a = 1; export type T = typeof sv }',
          'A.B.C.a',
        ],
        // an alias to a nested namespace's member is followed to the member,
        // as a direct `Inner.T` is
        [
          'a type export reaching a value through a qualified name of a nested namespace',
          `export namespace N {
  namespace Inner { export type T = typeof sv }
  type L = Inner.T
  export type U = L
  export const x = 2
}`,
          'N.x',
          2,
        ],
        [
          'a type export reaching a value through an import alias of a nested namespace',
          `export namespace N {
  namespace Inner { export type T = typeof sv }
  import Alias = Inner.T
  type L = Alias
  export type U = L
  export const x = 2
}`,
          'N.x',
          2,
        ],
        [
          "a running function's annotation frees the value it names",
          'export function show(x: typeof sv | null) { return x === null ? 1 : 2 }',
          'show(null)',
        ],
        [
          'a default parameter that reads the value keeps it',
          'export class K { m(x: typeof sv = sv) { return typeof x } }',
          'new K().m()',
          'object',
        ],
        [
          'a field that reads the value keeps it',
          'export class K { declare q: typeof sv; p = sv }',
          'typeof new K().p',
          'object',
        ],
        [
          'a namespace merged with an overloaded function keeps the value it reads',
          `function nf(x: typeof sv): number
function nf(x: unknown) { return 1 }
namespace nf { export const v = sv }
export { nf }`,
          'typeof nf.v',
          'object',
        ],
        [
          'a value kept code reads stays beside both spellings',
          `type LocalAlias = typeof sv
export { LocalAlias }
export default interface Shape { v: typeof sv }`,
          'typeof sv',
          'object',
        ],
        [
          'a value kept code reads too stays',
          'type LocalAlias = typeof sv\nexport type Exported = LocalAlias',
          'typeof sv',
          'object',
        ],
      ] as Array<[string, string, string?, unknown?]>
    ).map(
      ([name, decl, run = '1', value = 1]): Row => ({
        name,
        code: `${SO}import { getServerVal } from './db.server'
const sv = getServerVal()
${decl}
export const f = createServerOnlyFn(() => 1)
export const run = () => ${run}
`,
        expected: { value },
        ...(value === 'object' ? {} : { gone: true }),
      }),
    ),
    {
      // the import leaves with the body that read its value
      name: 'an export default of an inline type import',
      code: `${SO}import { getServerVal, type Secret } from './db.server'
export const f = createServerOnlyFn(() => getServerVal())
export default Secret
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an export default of a type-only import',
      code: `${SO}import type { Secret } from './db.server'
export default Secret
export const f = createServerOnlyFn(() => 1)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an export default of the value stays',
      code: `${SO}import { getServerVal } from './db.server'
const sv = getServerVal()
type LocalAlias = typeof sv
export default sv
export const f = createServerOnlyFn((): LocalAlias => sv)
export const run = () => 1
`,
      expected: { value: 1 },
    },
    {
      // a type never keeps a value, in a function that runs too
      name: 'a local value only an overload signature names leaves',
      code: `${SO}import { record } from './record'
export function h() {
  const loc = record('loc')
  type L = typeof loc
  function g(x: L): void
  function g(x: unknown) { return 1 }
  return g(1)
}
export const f = createServerOnlyFn(() => 1)
export const run = () => h()
`,
      expected: { value: 1 },
    },
    {
      name: 'a nested namespace value the kept code reads stays beside its alias',
      code: `${SO}import { record } from './record'
export namespace N {
  namespace Inner { export const v = record('v'); export type T = typeof v }
  type L = Inner.T
  export type U = L
  export const x = Inner.v
}
export const f = createServerOnlyFn(() => 1)
export const run = () => N.x
`,
      expected: { value: 'v', calls: ['v'] },
    },
    {
      name: 'export type { X } of a name that is a value and a type',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const Shape = seen.push('registered')
type Shape = typeof db
export type { Shape }
export const fn = createServerOnlyFn(() => 1)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'export { type X } of a name that is a value and a type',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const Shape = seen.push('registered')
type Shape = typeof db
const keep = 1
export { keep, type Shape }
export const fn = createServerOnlyFn(() => 1)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'export type { x } of a value',
      code: `${DB}const db = getServerDb()
export type { db }
export const fn = createServerOnlyFn(() => 1)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an exported type naming a destructured leaf',
      code: `${SO}import { getServerDefault } from './db.server'
const { kept, srv = getServerDefault() } = (globalThis as any).cfg ?? {}
export const ok = kept
export type SrvT = typeof srv
export const f = createServerOnlyFn(() => 1)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an exported type naming a hoisted var',
      code: `${DB}if (typeof globalThis !== 'undefined') {
  var db = getServerDb()
}
export type DbT = typeof db
export const f = createServerOnlyFn(() => 1)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
  ])('$name', check)
})

// A namespace with runtime content is a value, read whole. A namespace that
// holds only types is a type declaration: a qualified name follows the member
// it names, and never a value declared beside the namespace; an enum's member
// names the enum.
describe('namespaces', () => {
  test.each<Row>([
    {
      name: 'a type-only namespace alone',
      code: `${DB}const db = getServerDb()
namespace N { export type T = typeof db }
export const fn = createServerOnlyFn((): N.T => null as any)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a type-only namespace beside a registration',
      code: `${SO}const seen: Array<string> = []
const Bar = seen.push('registered')
namespace Bar { export type T = string }
export const fn = createServerOnlyFn((): Bar.T => 'x')
export const run = () => seen.length
`,
      expected: { value: 1 },
    },
    {
      name: 'a type-only namespace beside a value names server code',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const API = seen.push('registered')
namespace API { export type Options = typeof db }
export const fn = createServerOnlyFn((x: API.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'only the member named',
      code: `${DB}const seen: Array<string> = []
const API = seen.push('registered')
const db = getServerDb()
const independent = seen.push('second')
namespace API { export type Options = typeof db; export type Other = typeof independent }
export const fn = createServerOnlyFn((x: API.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a nested type-only namespace',
      code: `${DB}const db = getServerDb()
namespace App { export namespace API { export type Options = typeof db } }
export const fn = createServerOnlyFn(() => ({}) as App.API.Options)
export const run = () => 42
`,
      expected: { value: 42 },
      gone: true,
    },
    {
      name: 'a namespace with a value member is a value',
      code: `${DB}const db = getServerDb()
namespace API { export type Options = typeof db; export const active = 42 }
export const fn = createServerOnlyFn((x: API.Options) => x)
export const run = () => API.active
`,
      expected: { value: 42 },
      gone: true,
    },
    {
      name: 'a class beside a type-only namespace',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
class Billing { static { seen.push('registered') } }
namespace Billing { export type Request = typeof db }
export const fn = createServerOnlyFn((x: Billing.Request) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a live class beside a type-only namespace of two members',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const other = seen.push('other')
class Foo { static reg = seen.push('class') }
namespace Foo { export type Options = typeof db; export type Other = typeof other }
export const fn = createServerOnlyFn((x: Foo.Options) => x)
export const run = () => [seen.length, typeof Foo]
`,
      expected: { value: [2, 'function'] },
      gone: true,
    },
    {
      name: 'a dotted type-only namespace of two members',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const other = seen.push('other')
namespace App.API { export type Options = typeof db; export type Other = typeof other }
export const fn = createServerOnlyFn((x: App.API.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a value read does not follow the namespace beside it',
      code: `${SO}const seen: Array<string> = []
const other = seen.push('other')
const API = 1
namespace API { export type Other = typeof other }
export const fn = createServerOnlyFn(() => API)
export const run = () => seen.length
`,
      expected: { value: 1 },
    },
    {
      name: 'typeof does not follow the namespace beside it',
      code: `${SO}const seen: Array<string> = []
const other = seen.push('other')
const API = 1
namespace API { export type Other = typeof other }
export const fn = createServerOnlyFn(() => null as unknown as typeof API)
export const run = () => seen.length
`,
      expected: { value: 1 },
    },
    {
      name: 'an interface extending a namespace member',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const other = seen.push('other')
namespace API { export interface Options { d: typeof db } export type Other = typeof other }
interface Extended extends API.Options {}
export const fn = createServerOnlyFn((x: Extended) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a type export of a value and a type-only namespace',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const API = seen.push('registered')
namespace API { export type Options = typeof db }
export type { API }
export const fn = createServerOnlyFn(() => 1)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a dotted namespace beside a reopened one names the member by its space',
      code: `${SO}const seen: Array<string> = []
const marker = seen.push('ready')
const dep = seen.push('orphan')
namespace A.B { export type Spare = typeof marker }
namespace A { export type B = typeof dep }
export const fn = createServerOnlyFn((arg: A.B) => arg)
export const run = () => seen
`,
      expected: { value: ['ready'] },
    },
    {
      name: 'an enum member written as a template key names the enum',
      code: `${SO}const seen: Array<string> = []
const marker = seen.push('ready')
enum E { [\`Hi\`] = 1 }
namespace E { export type Extra = typeof marker }
export const fn = createServerOnlyFn((e: E.Hi) => e)
export const run = () => seen
`,
      expected: { value: ['ready'] },
    },
    {
      name: 'a reopened type-only namespace',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const other = seen.push('other')
namespace API { export type Other = typeof other }
namespace API { export type Options = typeof db }
export const fn = createServerOnlyFn((x: API.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an enum member type names the enum',
      code: `${SO}import { getServerVal } from './db.server'
enum E { A = getServerVal() as number }
export const fn = createServerOnlyFn((x: E.A) => x)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an enum member beside a type-only namespace names the enum',
      code: `${READY}enum Mode { Read = db.query().length }
namespace Mode { export type Registration = typeof registered }
export const fn = createServerOnlyFn((input: Mode.Read) => input)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a namespace member beside an enum names the namespace',
      code: `${READY}enum Mode { Read = seen.push('enum') }
namespace Mode { export type Request = typeof db }
export const fn = createServerOnlyFn((input: Mode.Request) => input)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a plain reference to an interface beside a type-only namespace',
      code: `${READY}interface Model { db: typeof db }
namespace Model { export type Registration = typeof registered }
export const fn = createServerOnlyFn((input: Model) => input)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a value, an interface and a type-only namespace of one name',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const Foo = seen.push('val')
const other = seen.push('other')
interface Foo { db: typeof db }
namespace Foo { export type Bar = typeof other }
export const fn = createServerOnlyFn((x: Foo) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a member that is an interface and a namespace',
      code: `${READY}namespace App { export interface Model { db: typeof db }
 export namespace Model { export type Reg = typeof registered } }
export const fn = createServerOnlyFn((x: App.Model) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a member namespace as a prefix',
      code: `${DB}const seen: Array<string> = []
const db = (seen.push('db'), getServerDb())
const registered = seen.push('ready')
namespace App { export interface Model { db: typeof db }
 export namespace Model { export type Reg = number } }
export const fn = createServerOnlyFn((x: App.Model.Reg) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
    },
  ])('$name', check)
})

// A `declare` of a value is the value's own text, erased with the types: what
// its type names leaves with the code that named it. A definition beside a
// `declare` of its name runs, and code that reads it keeps it.
describe('ambient declarations', () => {
  test.each<Row>([
    {
      name: 'declare type',
      code: `${DB}const db = getServerDb()
declare type Opts = typeof db
export const fn = createServerOnlyFn((x: Opts) => x)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'declare interface',
      code: `${DB}const db = getServerDb()
declare interface Opts { d: typeof db }
export const fn = createServerOnlyFn((x: Opts) => x)
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a member of a declare namespace',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const other = seen.push('other')
declare namespace Amb { export type Opts = typeof db; export type Other = typeof other }
export const fn = createServerOnlyFn((x: Amb.Opts) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "a reopened ambient namespace's implicit member",
      code: `${READY}declare namespace App { export interface Locals { requestId: string } }
declare namespace App { interface Locals { db: typeof db } }
export const fn = createServerOnlyFn((x: App.Locals) => x.db)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "an ambient namespace's implicit members",
      code: `${READY}declare namespace App { interface Locals { db: typeof db }
 interface Registration { value: typeof registered } }
export const fn = createServerOnlyFn((x: App.Locals) => x.db)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: "a namespace's implicit members in declare global",
      code: `${READY}declare global { namespace TenantContext { interface Locals { db: typeof db }
 interface Registration { value: typeof registered } } }
export const fn = createServerOnlyFn((x: TenantContext.Locals) => x.db)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare function named in a type',
      code: `${READY}declare function lookup(): typeof db
export const fn = createServerOnlyFn((x: ReturnType<typeof lookup>) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare class named in a type',
      code: `${READY}declare class Svc { db: typeof db }
export const fn = createServerOnlyFn((x: Svc) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare function beside a type-only namespace',
      code: `${READY}declare function make(): typeof db
namespace make { export type Reg = typeof registered }
export const fn = createServerOnlyFn((x: ReturnType<typeof make>) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare const named by typeof',
      code: `${DB}const db = getServerDb()
declare const env: { db: typeof db }
export const fn = createServerOnlyFn((x: typeof env) => [x, env.db])
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare function only called',
      code: `${DB}const db = getServerDb()
declare function lookup(): typeof db
export const fn = createServerOnlyFn(() => lookup())
export const run = () => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'declare const with two declarators',
      code: `${READY}declare const { env }: { env: typeof db }, other: typeof registered
export const fn = createServerOnlyFn(() => env)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a const of declare global',
      code: `${READY}declare global { const __serverCtx: { db: typeof db } }
export const fn = createServerOnlyFn(() => __serverCtx.db)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'declare var beside var',
      code: `${READY}declare var x: typeof db
var x = { query: () => 'client' }
export const fn = createServerOnlyFn(() => x.query())
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a declare var beside a var in a namespace, nobody names',
      code: `${DB}const seen: Array<string> = []
const db = (seen.push('db'), getServerDb())
const registered = seen.push('ready')
namespace N { export declare var x: { db: typeof db }; export var x = {} }
export const fn = createServerOnlyFn(() => 1)
export const run = () => seen.length
`,
      expected: { value: 2 },
    },
    {
      name: 'a declare const nobody names',
      code: `${DB}const seen: Array<string> = []
const db = (seen.push('db'), getServerDb())
const registered = seen.push('ready')
declare const env: { db: typeof db }
export const fn = createServerOnlyFn(() => 1)
export const run = () => seen.length
`,
      expected: { value: 2 },
    },
    {
      name: 'a declare const live code reads',
      code: `${DB}const db = getServerDb()
declare const env: { db: typeof db }
export const fn = createServerOnlyFn((x: typeof env) => x)
export const run = () => typeof db
`,
      expected: { value: 'object' },
    },
    {
      name: 'a const of declare global live code reads',
      code: `${READY}declare global { const __serverCtx: { db: typeof db } }
export const fn = createServerOnlyFn(() => __serverCtx.db)
export const run = () => [seen.length, typeof db]
`,
      expected: { value: [1, 'object'] },
    },
  ])('$name', check)
})

// A type-only import names nothing of the module. `import A = N.M` is a name
// for what `N.M` names: a reference to it for a type names what the whole
// path selects there, and every alias of a chain it goes through leaves
// unread.
describe('imports and aliases of types', () => {
  test.each<Row>([
    {
      name: 'a type-only import beside a const and a namespace, qualified',
      code: `${READY}import type { ApiResponse as X } from './client-dep'
const X = seen.push('value')
namespace X { export type T = typeof db }
export const fn = createServerOnlyFn((x: X.T) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a type-only import beside a const',
      code: `${READY}import type { ApiResponse as X } from './client-dep'
const X = seen.push('value')
export const fn = createServerOnlyFn((x: X<1>) => [x, db])
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'an alias of a member beside a const',
      code: `${READY}const Kit = seen.push('client')
namespace Kit { export type Options = typeof db }
import A = Kit.Options
export const fn = createServerOnlyFn((x: A) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'an alias of a namespace beside a class',
      code: `${READY}class Kit { static s = seen.push('class') }
namespace Kit { export type Options = typeof db }
import A = Kit
export const fn = createServerOnlyFn((x: A.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'an alias of a const, a type and a namespace of one name, named as a type',
      code: `${READY}const other = seen.push('other')
const Kit = seen.push('client')
type Kit = typeof db
namespace Kit { export type T = typeof other }
import A = Kit
export const fn = createServerOnlyFn(() => { const x: A = null as any; return x })
export const run = () => seen.length
`,
      expected: { value: 3 },
      gone: true,
    },
    {
      name: 'an alias read by value',
      code: `${READY}const Kit = db
namespace Kit { export type Options = number }
import A = Kit
export const fn = createServerOnlyFn(() => A)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an alias named as a type and its value read',
      code: `${READY}const Kit = db
namespace Kit { export type Options = number }
import A = Kit
export const fn = createServerOnlyFn((x: A.Options) => [x, Kit])
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an alias named as a type beside a live value',
      code: `${READY}const Kit = (seen.push('kit'), db)
namespace Kit { export type Options = number }
import A = Kit
export const fn = createServerOnlyFn((x: A.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
    },
    {
      name: 'an alias inside a namespace body',
      code: `${READY}const Kit = seen.push('client')
namespace Kit { export type Options = typeof db }
export namespace Outer {
  import A = Kit
  export const fn = createServerOnlyFn((x: A.Options) => x)
}
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a chain in a namespace body',
      code: `${READY}const Kit = db
namespace Kit { export type Options = number }
export namespace Outer {
  import Local = Kit
  import Options = Local.Options
  export const fn = createServerOnlyFn((x: Options) => [x, Kit])
}
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a chain across scopes',
      code: `${READY}const Kit = db
namespace Kit { export type Options = number }
import Local = Kit
export namespace Outer {
  import Options = Local.Options
  export const fn = createServerOnlyFn((x: Options) => [x, Kit])
}
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a chain of three hops',
      code: `${DB}const seen: Array<string> = []
const registered = seen.push('ready')
const Kit = getServerDb()
namespace Kit {
  export type Options = typeof Kit
  export type Sib = typeof registered
}
import A = Kit
import B = A
import C = B
export const fn = createServerOnlyFn((x: C.Options) => [x, Kit])
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'a chain beside a registration',
      code: `${READY}const Kit = seen.push('client')
namespace Kit { export type Options = typeof db }
import Local = Kit
import Options = Local.Options
export const fn = createServerOnlyFn((x: Options) => x)
export const run = () => seen.length
`,
      expected: { value: 2 },
      gone: true,
    },
    {
      name: 'a chain whose intermediate alias live code reads',
      code: `${READY}const Kit = db
namespace Kit { export type Options = number }
import Local = Kit
import Options = Local.Options
export const fn = createServerOnlyFn((x: Options) => [x, Kit])
export const run = () => [Local === db, seen.length]
`,
      expected: { value: [true, 1] },
    },
    {
      name: 'a chain whose intermediate alias live code reads, two registrations',
      code: `${DB}const seen: Array<string> = []
const registered = seen.push('ready')
const db = getServerDb()
const Kit = seen.push('client')
namespace Kit {
  export type Options = typeof db
  export type Sib = typeof registered
}
import A = Kit
import B = A
export const fn = createServerOnlyFn((x: B.Options) => x)
export const live = () => A
export const run = () => [seen.length, live()]
`,
      expected: { value: [2, 2] },
      gone: true,
    },
  ])('$name', check)
})

// Type declarations in functions, blocks and namespace bodies, names a local
// shadows, overloads, and `declare` shapes, each named only by erased code.
describe('local and nested type declarations', () => {
  test.each<Row>([
    {
      name: 'an inner const does not capture a type reference to an outer alias',
      code: `${SO}import { record, calls } from './record'
import { getServerDb } from './db.server'
type Db = ReturnType<typeof getServerDb>
export function run() {
  const Db = record('registered')
  const fn = createServerOnlyFn((x: Db) => x)
  return calls.length
}
`,
      expected: { value: 1, calls: ['registered'] },
      gone: true,
    },
    {
      name: 'local overloads only erased code calls',
      code: `${SO}import { getServerVal } from './db.server'
export function run() {
  function load(a: string): number
  function load(a: any) { return getServerVal() }
  const fn = createServerOnlyFn(() => load('x'))
  return typeof fn
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local const and type of one name',
      code: `${SO}import { record, calls } from './record'
import { getServerDb } from './db.server'
export function run() {
  const Kit = getServerDb()
  type Kit = { a: 1 }
  const fn = createServerOnlyFn(() => Kit)
  return typeof fn
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local class and interface of one name',
      code: `${SO}import { record, calls } from './record'
import { getServerDb } from './db.server'
export function run() {
  class Kit { static db = getServerDb() }
  interface Kit { a: 1 }
  const fn = createServerOnlyFn((x: Kit) => x)
  return typeof fn
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local enum',
      code: `${SO}import { record, calls } from './record'
import { getServerVal } from './db.server'
export function run() {
  enum Kit { A = getServerVal() as any }
  const fn = createServerOnlyFn(() => Kit.A)
  return typeof fn
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local namespace',
      code: `${SO}import { record, calls } from './record'
import { getServerVal } from './db.server'
export namespace Out {
  namespace Kit { export const v = getServerVal() }
  export const fn = createServerOnlyFn(() => Kit.v)
}
export const run = () => typeof Out.fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local import alias of a value',
      code: `${SO}import { record, calls } from './record'
import { getServerVal } from './db.server'
namespace Kit { export const v = getServerVal }
export namespace Out {
  import V = Kit.v
  export const fn = createServerOnlyFn(() => V())
}
export const run = () => typeof Out.fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a const of a namespace nested in a declare namespace',
      code: `${SO}import { record, calls } from './record'
import { getServerDb } from './db.server'
declare namespace Env { namespace Inner { const db: ReturnType<typeof getServerDb> } }
export const fn = createServerOnlyFn(() => Env.Inner.db)
export const run = () => typeof fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: "a declare class's static member",
      code: `${SO}import { record, calls } from './record'
import { getServerDb } from './db.server'
declare class Repo { static db: ReturnType<typeof getServerDb> }
export const fn = createServerOnlyFn(() => Repo.db)
export const run = () => typeof fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a declare enum',
      code: `${DB}declare enum Mode { A = 1 }
type T = ReturnType<typeof getServerDb>
declare const val: T
export const fn = createServerOnlyFn(() => [Mode.A, val])
export const run = () => typeof fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'an alias of an outer function named by erased code in an inner one',
      code: `${DB}const db = getServerDb()
export function run() {
  type T = typeof db
  function inner() { return createServerOnlyFn((x: T) => x) }
  return typeof inner()
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'an interface in a block',
      code: `${DB}const db = getServerDb()
export function run() {
  if (true) {
    interface I { a: typeof db }
    const f = createServerOnlyFn((x: I) => x)
    return typeof f
  }
}
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: "a helper's signature type",
      code: `${DB}const db = getServerDb()
type T = typeof db
function helper(x: T) { return x }
export const f = createServerOnlyFn(() => helper)
export const run = () => typeof f
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: "a namespace body's local type",
      code: `${DB}export namespace NS {
  const db = getServerDb()
  type T = typeof db
  export const f = createServerOnlyFn((x: T) => x)
}
export const run = () => typeof NS.f
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'an alias erased code and a live signature both name',
      code: `${DB}export function run() {
  const db = getServerDb()
  type T = typeof db
  const live = (x?: T) => 'live'
  const f = createServerOnlyFn((x: T) => x)
  return [live(), typeof f]
}
`,
      expected: { value: ['live', 'function'] },
      gone: true,
    },
    {
      name: 'a type inside a kept isomorphic region of a reached helper',
      code: `import { createServerOnlyFn, createIsomorphicFn, createClientOnlyFn, createServerFn, Hydrate } from '@tanstack/react-start'
import { getServerDb } from './db.server'
const db = getServerDb()
type T = typeof db
function helper() { return createIsomorphicFn().client((x?: T) => x).server(() => 1) }
export const f = createServerOnlyFn(() => helper)
export const run = () => typeof f
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a local alias of a local value beside a module value of its name',
      code: `${SO}import { record } from './record'
import { getServerDb } from './db.server'
const db = record('top')
export function run() {
  const db = getServerDb()
  type T = typeof db
  const f = createServerOnlyFn((x: T) => x)
  return typeof f
}
`,
      expected: { value: 'function', calls: ['top'] },
      gone: true,
    },
  ])('$name', check)
})

// An alias chain of any length, and a type a reopened namespace's other block
// declares.
describe('alias chains and reopened namespaces', () => {
  test.each<Row>([
    {
      name: 'a chain of twelve import aliases named for a type',
      code: `${DB}const seen: Array<string> = []
const db = getServerDb()
const Kit = seen.push('ready')
namespace Kit { export type Options = typeof db }
import A0 = Kit
import A1 = A0
import A2 = A1
import A3 = A2
import A4 = A3
import A5 = A4
import A6 = A5
import A7 = A6
import A8 = A7
import A9 = A8
import A10 = A9
import A11 = A10
export const fn = createServerOnlyFn((x: A11.Options) => x)
export const run = () => seen.length
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      // live code reads an intermediate alias by value: the value it names stays
      name: 'a chain of twelve import aliases, one read by value',
      code: `${DB}const db = getServerDb()
const Kit = db
namespace Kit { export type Options = number }
import A0 = Kit
import A1 = A0
import A2 = A1
import A3 = A2
import A4 = A3
import A5 = A4
import A6 = A5
import A7 = A6
import A8 = A7
import A9 = A8
import A10 = A9
import A11 = A10
export const fn = createServerOnlyFn((x: A11.Options) => x)
export const run = () => A0 === db
`,
      expected: { value: true },
    },
    {
      name: 'a type the first block of a reopened namespace declares, named in the second',
      code: `${DB}namespace NS {
  const db = getServerDb()
  export type T = typeof db
}
namespace NS {
  export const fn = createServerOnlyFn((x: T) => x)
}
export const run = () => typeof NS.fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a type alias of a reopened namespace naming the other block’s type',
      code: `${DB}const db = getServerDb()
namespace NS {
  export type T = typeof db
}
namespace NS {
  export type U = T
}
export const fn = createServerOnlyFn((x: NS.U) => x)
export const run = () => typeof fn
`,
      expected: { value: 'function' },
      gone: true,
    },
    {
      name: 'a reopened namespace whose live member reads the value',
      code: `${DB}namespace NS {
  const db = getServerDb()
  export type T = typeof db
  export const kept = () => db
}
namespace NS {
  export const fn = createServerOnlyFn((x: T) => x)
}
export const run = () => typeof NS.kept()
`,
      expected: { value: 'object' },
    },
    {
      name: 'a reopened namespace whose second block shadows the type',
      code: `${SO}const seen: Array<string> = []
namespace NS {
  const reg = seen.push('reg')
  export type T = typeof reg
}
namespace NS {
  export function make() {
    type T = number
    return createServerOnlyFn((x: T) => x)
  }
}
export const run = () => [seen.length, typeof NS.make()]
`,
      expected: { value: [1, 'function'] },
    },
  ])('$name', check)
})

// A type never keeps a value: type exports and exported erased declarations
// are removed text whatever else the module holds; an import that only types
// in code that stays name is the host's (`verbatimModuleSyntax`), however many
// aliases lead to it; what runs for JSX is read by value.
describe('a type never keeps a value', () => {
  const M = `export const f = createServerOnlyFn(() => 1)\nexport const run = () => 1\n`
  test.each<Row>([
    ...[
      ['an exported alias', 'export type A = typeof getServerVal'],
      [
        'an exported interface',
        'export interface I { f: typeof getServerVal }',
      ],
      ['a type export of the import', 'export type { getServerVal }'],
      ['an inline type export of the import', 'export { type getServerVal }'],
      [
        'an exported declare function',
        'export declare function g(x: typeof getServerVal): void',
      ],
      [
        "an exported namespace's type",
        'export namespace N { export type T = typeof getServerVal }',
      ],
      [
        'an export default interface',
        'export default interface I { f: typeof getServerVal }',
      ],
      [
        'an exported declare class extending the import',
        'export declare class C extends getServerVal {}',
      ],
      [
        'a declare class extending the import, exported as the default',
        'declare class C extends getServerVal {}\nexport default C',
      ],
    ].map(
      ([name, decl]): Row => ({
        name: `${name} frees an import only it names`,
        code: `${SO}import { getServerVal } from './db.server'\n${decl}\n${M}`,
        expected: { value: 1 },
        gone: true,
      }),
    ),
    ...[
      [
        'an abstract member',
        'export abstract class C {\n  abstract [getServerVal.name](): void\n}',
      ],
      [
        'a declare field',
        'export class C {\n  declare [getServerVal.name]: string\n}',
      ],
    ].map(
      ([name, decl]): Row => ({
        name: `the computed key of ${name} keeps no import removed code reads`,
        code: `${SO}import { getServerVal } from './db.server'
${decl}
export const f = createServerOnlyFn(() => getServerVal())
export const run = () => 1
`,
        expected: { value: 1 },
        gone: true,
      }),
    ),
    {
      name: 'a type export of the import frees it beside a type naming a value',
      code: `${SO}import { getServerVal } from './db.server'
export type { getServerVal }
const local = 1
export const f = createServerOnlyFn(() => 1)
export const run = (x?: typeof local) => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    {
      name: 'an exported declare class extending the import, beside a type naming a value',
      code: `${SO}import { getServerVal as Base } from './db.server'
export declare class D extends Base {}
const local = 1
export const f = createServerOnlyFn(() => 1)
export const run = (x?: typeof local) => 1
`,
      expected: { value: 1 },
      gone: true,
    },
    ...[
      ['an alias', 'type Local = Registered', 'Local'],
      ['two aliases', 'type A = Registered\ntype B = A', 'B'],
      ['an interface', 'interface I { r: Registered }', 'I'],
      ['an alias of its typeof', 'type Local = typeof Registered', 'Local'],
    ].flatMap(
      ([name, decl, type]): Array<Row> => [
        {
          name: `an import only ${name} names stays for a type that stays`,
          code: `${SO}import { Registered } from './register'
${decl}
export const f = createServerOnlyFn(() => 1)
export const run = (a?: ${type}) => 1
`,
          expected: { value: 1, calls: ['registered'] },
        },
        {
          name: `an import only ${name} names stays for a type that stays, beside a type naming a value`,
          code: `${SO}import { Registered } from './register'
${decl}
const local = 1
export const f = createServerOnlyFn(() => 1)
export const run = (a?: ${type}, b?: typeof local) => 1
`,
          expected: { value: 1, calls: ['registered'] },
        },
      ],
    ),
    {
      name: 'an import a local alias in a function names stays for a type that stays',
      code: `${SO}import { Registered } from './register'
const local = 1
export const f = createServerOnlyFn(() => 1)
export function run(b?: typeof local) {
  type Local = Registered
  const use = (a?: Local) => 1
  return use()
}
`,
      expected: { value: 1, calls: ['registered'] },
    },
    // a classic JSX transform calls the factories
    {
      name: 'a classic JSX factory only a type names',
      code: `/** @jsxRuntime classic */
/** @jsx h */
${SO}const h = (type: unknown) => type
type H = typeof h
export const f = createServerOnlyFn(() => 1)
export const run = (unused?: H) => <b />
`,
      expected: { value: 'b' },
    },
    {
      name: 'a classic JSX fragment factory only a type names',
      code: `/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Frag */
${SO}const h = (type: unknown) => type
const Frag = 'frag'
export const f = createServerOnlyFn(() => 1)
export const run = (unused?: typeof h | typeof Frag) => <>x</>
`,
      expected: { value: 'frag' },
    },
    {
      name: 'a non-ASCII classic JSX factory and fragment only a type names',
      code: `/** @jsxRuntime classic */
/** @jsx hΩ */
/** @jsxFrag Fragé */
${SO}const hΩ = (type: unknown) => type
const Fragé = 'frag'
export const f = createServerOnlyFn(() => 1)
export const run = (unused?: typeof hΩ | typeof Fragé) => [<b />, <>x</>]
`,
      expected: { value: ['b', 'frag'] },
    },
    {
      name: 'an imported classic JSX factory erased code names',
      code: `/** @jsxRuntime classic */
/** @jsx h */
${SO}import { h } from './client-dep'
export const f = createServerOnlyFn(() => null as unknown as typeof h)
export const run = () => <b />
`,
      expected: { value: 'b' },
    },
    {
      // a classic JSX runtime the bundler may be set to calls a `React` of
      // the module's own, in any scope
      name: 'a function-local React only a type names stays',
      code: `${SO}import { record } from './record'
export const f = createServerOnlyFn(() => 1)
export function run() {
  const React = record('react')
  const probe = (unused?: typeof React) => 1
  return [probe(), <b />].length
}
`,
      expected: { value: 2, calls: ['react'] },
    },
    // a `declare` stays as written; an import its text names is the host's
    // unless removed text leads to it
    {
      name: 'an import a declare const names stays when a type that stays names it',
      code: `${SO}import { Registered } from './register'
declare const x: Registered
export const f = createServerOnlyFn(() => 1)
export const run = (a?: typeof x) => 1
`,
      expected: { value: 1, calls: ['registered'] },
    },
    {
      name: 'an import a declare class extends stays when a type that stays names it',
      code: `${SO}import { Registered } from './register'
declare class D extends Registered {}
export const f = createServerOnlyFn(() => 1)
export const run = (d?: D) => 1
`,
      expected: { value: 1, calls: ['registered'] },
    },
    {
      name: 'a declare const nobody names, merged with a type of its name, keeps what it names',
      code: `${SO}import { record } from './record'
const sv = record('sv')
declare const x: { a: typeof sv }
type x = number
export const f = createServerOnlyFn(() => 1)
export const run = () => 1
`,
      expected: { value: 1, calls: ['sv'] },
    },
  ])('$name', check)
})
