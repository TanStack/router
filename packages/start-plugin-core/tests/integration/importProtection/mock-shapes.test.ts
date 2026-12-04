/**
 * A client importer of a denied package or file gets a safe mock of every
 * value it reads, whatever the import form or the export shape (SPEC J6.8,
 * J6.2), in Vite dev and mock-mode builds, and a build's client holds none of
 * the case's or the shared packages' secrets. One app per host holds every case,
 * in `src/<slug>/`.
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { runViteClient, startBrowserProtectedDevServer } from './client-pages'
import { slug } from './hosts'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

/** Vite dev with the default `mockAccess: 'error'`: the mock reports each use. */
const reportingDev = "vite dev, mockAccess 'error'"
type Host =
  | 'vite dev'
  | typeof reportingDev
  | `${(typeof startBundlers)[number]} build`
const hosts: Array<Host> = [
  'vite dev',
  reportingDev,
  ...startBundlers.map((bundler) => `${bundler} build` as const),
]

interface MockCase {
  /** Files of `src/<slug>/` (a `node_modules/` path is the app's); `entry.ts` may export `read`. */
  files: Record<string, string>
  /** Exports of `entry.ts` read after `read()`'s values. */
  reexported?: Array<string>
  /** What the reads give, described. */
  expected: Array<string>
  /** Where it runs (default: every host but `reportingDev`). */
  hosts?: Array<Host>
}

const mock = 'a safe mock'

const oddNames = [
  'valid',
  '_private',
  '$ref',
  'camelCase',
  'A',
  '1foo',
  'foo-bar',
  'foo.bar',
  'foo bar',
  '~lead',
  'a~b',
  'a:b',
  '|x',
  'a^b',
  '*',
  'default',
]

const sdkNames = [
  'alpha',
  'beta',
  'gamma',
  'delta',
  'bar',
  'read',
  'write',
  'value',
  'kebab-name',
  'reexported',
  'a-b',
  ...oddNames.filter((name) => name !== 'default'),
]

function deniedPackage(name: string, names: Array<string>) {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: './index.js',
    }),
    [`node_modules/${name}/index.js`]: `${names
      .map((_, index) => `const v${index} = () => 'MARK_SECRET_${index}'`)
      .join('\n')}
export { ${names.map((exported, index) => `v${index} as ${JSON.stringify(exported)}`).join(', ')} }
export default { getSecret: () => 'MARK_SECRET_DEFAULT', 'foo-bar': 'MARK_SECRET_KEBAB' }
`,
  }
}

/** A denied dependency exporting `query` and `epsilon`; a case using it lists it, so its build checks the code. */
const dbLib = {
  'node_modules/db-lib/package.json': JSON.stringify({
    name: 'db-lib',
    type: 'module',
    exports: { '.': './index.js' },
  }),
  'node_modules/db-lib/index.js': `export const query = () => 'MARK_SECRET_DBLIB'
export const epsilon = () => ({ deep: () => 'MARK_SECRET_DBLIB' })
`,
}

/** A custom JSX runtime whose `jsx` renders `MARK_CUSTOM_JSX`. */
const customJsx = {
  'node_modules/custom-jsx/package.json': JSON.stringify({
    name: 'custom-jsx',
    type: 'module',
    exports: {
      './jsx-runtime': './jsx-runtime.js',
      './jsx-dev-runtime': './jsx-runtime.js',
    },
  }),
  'node_modules/custom-jsx/jsx-runtime.js': `export const Fragment = Symbol('Fragment')
export const jsx = () => 'MARK_CUSTOM_JSX'
export const jsxs = jsx
export const jsxDEV = jsx
`,
}

const packages = {
  ...deniedPackage('private-sdk', sdkNames),
  ...deniedPackage('other-sdk', ['beta']),
  'node_modules/private-config/package.json': JSON.stringify({
    name: 'private-config',
    exports: './config.json',
  }),
  'node_modules/private-config/config.json': `{ "secret": "MARK_SECRET_JSON" }\n`,
}

const quotedImports = (names: Array<string>) =>
  names.map((name, index) => `${JSON.stringify(name)} as n${index}`).join(', ')

/** A case whose one module, `entry.ts`, is `code`. */
const importer = (code: string, expected: Array<string>): MockCase => ({
  files: { 'entry.ts': code },
  expected,
})

/** An importer of `shape.server.ts` (exporting `code`, next to `files`) reading each of `names`. */
const fileCase = (
  code: string,
  names: Array<string>,
  files: Record<string, string> = {},
): MockCase => ({
  files: {
    ...files,
    'shape.server.ts': code,
    'entry.ts': `import * as ns from './shape.server'
export const read = () => [${names.map((exported) => `(ns as any)[${JSON.stringify(exported)}]`).join(', ')}]
`,
  },
  expected: names.map(() => mock),
})

const cases: Record<string, MockCase> = {
  'not denied': {
    files: {
      'ok.ts': `export const safe = 'MARK_REAL_OK'\n`,
      'entry.ts': `import { safe } from './ok'
import { alpha } from 'private-sdk'
export const read = () => [safe, alpha]
`,
    },
    expected: ['MARK_REAL_OK', mock],
  },
  'named imports': importer(
    `import { alpha, beta } from 'private-sdk'
export const read = () => [alpha, beta]
`,
    [mock, mock],
  ),
  'a default import': importer(
    `import def from 'private-sdk'
export const read = () => [def]
`,
    [mock],
  ),
  '`{ default as x }`': importer(
    `import { default as myDefault } from 'private-sdk'
export const read = () => [myDefault]
`,
    [mock],
  ),
  'namespace members': importer(
    `import * as ns from 'private-sdk'
export const read = () => [ns.alpha, ns.beta]
`,
    [mock, mock],
  ),
  'an optional namespace member call': importer(
    `import * as ns from 'private-sdk'
export const read = () => [ns.gamma?.()]
`,
    [mock],
  ),
  'a string-literal computed namespace member': importer(
    `import * as ns from 'private-sdk'
export const read = () => [ns['delta']]
`,
    [mock],
  ),
  'members of a default import': importer(
    `import mock from 'private-sdk'
export const read = () => [mock.getSecret, mock['foo-bar']]
`,
    [mock, mock],
  ),
  'a value specifier next to a type specifier': importer(
    `import { type Foo, bar } from 'private-sdk'
export const read = () => [bar as unknown as Foo]
`,
    [mock],
  ),
  'several imports of the same source': importer(
    `import { alpha } from 'private-sdk'
import { beta } from 'private-sdk'
export const read = () => [alpha, beta]
`,
    [mock, mock],
  ),
  'a string-keyed import specifier': importer(
    `import { "foo-bar" as x } from 'private-sdk'
export const read = () => [x]
`,
    [mock],
  ),
  'parenthesized namespace calls': importer(
    `import * as denied from 'private-sdk'
export const read = () => [(denied).read(), (denied)['write']()]
`,
    [mock, mock],
  ),
  're-exports': {
    files: { 'entry.ts': `export { alpha, beta } from 'private-sdk'\n` },
    reexported: ['alpha', 'beta'],
    expected: [mock, mock],
  },
  'a string-literal re-export': {
    files: { 'entry.ts': `export { "foo-bar" as baz } from 'private-sdk'\n` },
    reexported: ['baz'],
    expected: [mock],
  },
  'an import and a re-export of the same name': {
    files: {
      'entry.ts': `import { alpha } from 'private-sdk'
export { alpha } from 'private-sdk'
export const used = alpha
`,
    },
    reexported: ['alpha', 'used'],
    expected: [mock, mock],
  },
  'imports of several denied sources': importer(
    `import { alpha } from 'private-sdk'
import { beta } from 'other-sdk'
export const read = () => [alpha, beta]
`,
    [mock, mock],
  ),
  'every name an importer can use': {
    files: {
      'entry.ts': `import { ${quotedImports(oddNames)} } from 'private-sdk'
export const read = () => [${oddNames.map((_, index) => `n${index}`).join(', ')}]
`,
    },
    expected: oddNames.map(() => mock),
  },
  // Split: Vite's import analysis fails on a default and a string-keyed import in one declaration.
  'every form of import and re-export': {
    files: {
      'entry.ts': `import 'private-sdk'
import def, { type T, value } from 'private-sdk'
import { value as renamed, "kebab-name" as kebab } from 'private-sdk'
import * as ns from 'private-sdk'
export { type U, reexported, reexported as aliased, reexported as "string export", "a-b" as ab } from 'private-sdk'
export { default as renamedDefault } from 'private-sdk'
export const read = (): T => [def, ns.value, value, renamed, kebab] as unknown as T
`,
    },
    reexported: [
      'reexported',
      'aliased',
      'string export',
      'ab',
      'renamedDefault',
    ],
    // Five reads, then the five re-exports.
    expected: [mock, mock, mock, mock, mock, mock, mock, mock, mock, mock],
  },
  'a default import with an import attribute': importer(
    `import config from 'private-config' with { type: 'json' }
export const read = () => [config]
`,
    [mock],
  ),
  'a .ts module with angle-bracket type assertions': importer(
    `import { alpha } from 'private-sdk'
const identity = <T>(value: T) => value
export const read = () => [<unknown>identity(<unknown>alpha)]
`,
    [mock],
  ),
  'file: declarations': fileCase(
    `export function alpha() { return 'MARK_SECRET' }
export const beta = 'MARK_SECRET'
export class Gamma {}
`,
    ['alpha', 'beta', 'Gamma'],
  ),
  'file: export specifiers and aliases': fileCase(
    `const local = 'MARK_SECRET'
const x = 'MARK_SECRET'
export { local as renamed, x }
`,
    ['renamed', 'x'],
  ),
  'file: a default export next to a type-only re-export': fileCase(
    `export default function main() { return 'MARK_SECRET' }
export type { Foo } from './types'
`,
    ['default'],
    { 'types.ts': `export type Foo = string\n` },
  ),
  'file: object destructuring': fileCase(
    `const obj = { a: 'MARK_SECRET', b: 'MARK_SECRET' }
export const { a, b } = obj
`,
    ['a', 'b'],
  ),
  'file: array destructuring': fileCase(
    `const arr = ['MARK_SECRET', 'MARK_SECRET']
export const [x, y] = arr
`,
    ['x', 'y'],
  ),
  'file: an array destructuring rest element': fileCase(
    `const arr = ['MARK_SECRET', 'MARK_SECRET']
export const [first, ...others] = arr
`,
    ['first', 'others'],
  ),
  'file: renamed destructuring': fileCase(
    `const obj = { a: 'MARK_SECRET' }
export const { a: renamed } = obj
`,
    ['renamed'],
  ),
  'file: nested destructuring': fileCase(
    `const obj = { a: { b: 'MARK_SECRET', c: 'MARK_SECRET' } }
export const { a: { b, c } } = obj
`,
    ['b', 'c'],
  ),
  'file: destructuring with defaults': fileCase(
    `const obj: { a?: string; b?: string } = {}
export const { a = 'MARK_SECRET', b = 'MARK_SECRET' } = obj
`,
    ['a', 'b'],
  ),
  'file: a destructuring rest element': fileCase(
    `const obj = { a: 'MARK_SECRET', d: 'MARK_SECRET' }
export const { a, ...rest } = obj
`,
    ['a', 'rest'],
  ),
  'file: a default re-export alias': fileCase(
    `export { default as hello } from './secret-default'\n`,
    ['hello'],
    { 'secret-default.ts': `export default 'MARK_SECRET'\n` },
  ),
  'file: a string export name': fileCase(
    `const local = 'MARK_SECRET'
export { local as "foo-bar" }
`,
    ['foo-bar'],
  ),
  'file: every name an importer can use': fileCase(
    `const local = () => 'MARK_SECRET'
export { ${oddNames.map((name) => `local as ${JSON.stringify(name)}`).join(', ')} }
`,
    oddNames,
  ),
  // The enum itself is a known bug; it must not cost the other exports.
  'file: an enum next to other exports': fileCase(
    `export enum Color { Red = 'MARK_SECRET' }
export const secret = 'MARK_SECRET'
`,
    ['secret'],
  ),
  'a module re-exporting a denied file as a namespace': {
    files: {
      'secret.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
      'barrel.ts': `export * as secrets from './secret.server'\n`,
      'entry.ts': `import { secrets } from './barrel'
export const read = () => [secrets.secret()]
`,
    },
    expected: [mock],
  },
  'a denied file re-exporting a namespace': {
    files: {
      'helpers.ts': `export const format = () => 'MARK_SECRET'\n`,
      'lib.server.ts': `export * as helpers from './helpers'\n`,
      'entry.ts': `import { helpers } from './lib.server'
export const read = () => [helpers.format()]
`,
    },
    expected: [mock],
  },
  'a denied file exporting `delete`, used as `api.delete()`': {
    files: {
      'api.server.ts': `const remove = () => 'MARK_SECRET'
export { remove as delete }
`,
      'entry.ts': `import * as api from './api.server'
export const read = () => [api.delete()]
`,
    },
    expected: [mock],
  },
  'a denied file exporting `eval` and `arguments`': {
    files: {
      'api.server.ts': `const a = () => 'MARK_SECRET'
const b = () => 'MARK_SECRET'
export { a as eval, b as arguments }
`,
      'entry.ts': `import * as api from './api.server'
export const read = () => [api.eval(), api.arguments()]
`,
    },
    expected: [mock, mock],
  },
  'a JSX pragma leading a denied import': {
    files: {
      ...customJsx,
      'secret.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
      'page.tsx': `/** @jsxImportSource custom-jsx */
import { secret } from './secret.server'
export const Page = () => <div>{String(secret())}</div>
`,
      'entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
    },
    expected: ['MARK_CUSTOM_JSX'],
  },
  'a JSX pragma leading the import of a denied specifier': {
    files: {
      ...customJsx,
      ...dbLib,
      'page.tsx': `/** @jsxImportSource custom-jsx */
import { query } from 'db-lib'
export const Page = () => <div>{String(query())}</div>
`,
      'entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
    },
    expected: ['MARK_CUSTOM_JSX'],
  },
  'a JSX pragma after a directive, leading the import of a denied specifier': {
    files: {
      ...customJsx,
      ...dbLib,
      'page.tsx': `'use client'
/** @jsxImportSource custom-jsx */
import { query } from 'db-lib'
export const Page = () => <div>{String(query())}</div>
`,
      'entry.ts': `import { Page } from './page'
export const read = () => [Page()]
`,
    },
    expected: ['MARK_CUSTOM_JSX'],
  },
  // A classic JSX transform calls the factories the pragmas name where JSX
  // is; the mock of a CommonJS file owns only the names its importers read.
  'a denied CommonJS file read only by the classic JSX factories': {
    files: {
      'jsx.server.cjs': `exports.h = () => 'MARK_SECRET'
exports.Frag = 'MARK_SECRET'
`,
      'page.tsx': `/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Frag */
import { h, Frag } from './jsx.server.cjs'
export const Page = () => <div />
export const List = () => <></>
`,
      'entry.ts': `import { Page, List } from './page'
export const read = () => [Page(), List()]
`,
    },
    expected: [mock, mock],
  },
  'a denied CommonJS file read through its namespace by the classic JSX factories':
    {
      files: {
        'jsx.server.cjs': `exports.h = () => 'MARK_SECRET'
exports.Frag = 'MARK_SECRET'
`,
        'page.tsx': `/** @jsxRuntime classic */
/** @jsx ui.h */
/** @jsxFrag ui.Frag */
import * as ui from './jsx.server.cjs'
export const Page = () => <div />
export const List = () => <></>
`,
        'entry.ts': `import { Page, List } from './page'
export const read = () => [Page(), List()]
`,
      },
      expected: [mock, mock],
    },
  'a namespace member read in a function declared before the import': {
    files: {
      ...dbLib,
      'entry.ts': `export function read() {
  return [db.query()]
}
import * as db from 'db-lib'
`,
    },
    expected: [mock],
  },
  'a namespace member read with a computed key, of a denied file': {
    files: {
      'model.server.ts': `export const epsilon = () => ({ deep: () => 'MARK_SECRET' })\n`,
      'entry.ts': `import * as ns from './model.server'
const key = 'epsilon'
export const read = () => [ns[key](), ns[key]().deep()]
`,
    },
    expected: [mock, mock],
  },
  'a namespace member read with a computed key, of a denied specifier': {
    files: {
      ...dbLib,
      'entry.ts': `import * as ns from 'db-lib'
const key = 'epsilon'
export const read = () => [ns[key](), ns[key]().deep()]
`,
    },
    expected: [mock, mock],
  },
  'a denied file exporting an enum and a namespace': {
    files: {
      'model.server.ts': `export enum Color {
  Red = 'MARK_SECRET',
}
export namespace Util {
  export const x = 'MARK_SECRET'
}
`,
      'entry.ts': `import { Color, Util } from './model.server'
export const read = () => [Color.Red, Util.x]
`,
    },
    expected: [mock, mock],
  },
  // A denied CommonJS module's mock owns the names `require()` results are read by.
  'denied CommonJS files read through require()': {
    files: {
      'a.server.cjs': `exports.secret = () => 'MARK_SECRET'
exports.token = () => 'MARK_SECRET'
`,
      'b.server.cjs': `exports.one = () => 'MARK_SECRET'
exports.two = () => 'MARK_SECRET'
`,
      'd.server.cjs': `exports.only = () => 'MARK_SECRET'\n`,
      'entry.ts': `const { secret, token: t } = require('./a.server.cjs')
const b = require('./b.server.cjs')
const d = require('./d.server.cjs').only
export const read = () => [secret, t, b.one, b['two'], d]
`,
    },
    expected: [mock, mock, mock, mock, mock],
    // Vite dev serves the module to the browser as it is: `require` is undefined there.
    hosts: ['vite build', 'rsbuild build'],
  },
  'a denied CommonJS file whose require() result is read with a template key': {
    files: {
      't.server.cjs': `exports.foo = () => 'MARK_SECRET'\n`,
      'entry.ts':
        "const m = require('./t.server.cjs')\nexport const read = () => [m[`foo`]]\n",
    },
    expected: [mock],
    hosts: ['vite build', 'rsbuild build'],
  },
  'a denied CommonJS file whose require() result the module exports and calls a member of':
    {
      files: {
        'x.server.cjs': `exports.run = () => 'MARK_SECRET'\n`,
        'entry.ts': `export const api = require('./x.server.cjs')
export const read = () => [api.run()]
`,
      },
      expected: [mock],
      hosts: ['vite build', 'rsbuild build'],
    },
  'denied CommonJS files read through a wrapped require(), JSX or an import assignment':
    {
      files: {
        'a.server.cjs': `exports.paren = () => 'MARK_SECRET'\n`,
        'b.server.cjs': `exports.cast = () => 'MARK_SECRET'\n`,
        'c.server.cjs': `exports.Comp = () => 'MARK_SECRET'\n`,
        'd.server.cjs': `exports.assigned = () => 'MARK_SECRET'\n`,
        'view.tsx': `const ui = require('./c.server.cjs')
export const view = <ui.Comp />
`,
        'entry.ts': `import d = require('./d.server.cjs')
import { view } from './view'
export const read = () => [
  (require('./a.server.cjs')).paren,
  (require('./b.server.cjs') as any).cast,
  view.type,
  d.assigned,
]
`,
      },
      expected: [mock, mock, mock, mock],
      hosts: ['vite build', 'rsbuild build'],
    },
}

/** The reads `reportingDev` runs: a call, a computed member and a namespace re-export. */
const reportingCases = [
  'a denied file exporting `delete`, used as `api.delete()`',
  'a namespace member read with a computed key, of a denied specifier',
  'a module re-exporting a denied file as a namespace',
]

const names = Object.keys(cases)
const runsOn = (host: Host) =>
  host === reportingDev
    ? reportingCases
    : names.filter((name) => cases[name]!.hosts?.includes(host) ?? true)

/** Case `i`'s files: `src/<slug>/`, its `MARK_SECRET`s as `MARK_SECRET_C<i>_`. */
const caseFiles = (i: number): Record<string, string> =>
  Object.fromEntries(
    Object.entries(cases[names[i]!]!.files).map(([file, text]) =>
      file.startsWith('node_modules/')
        ? [file, text]
        : [
            `src/${slug(names[i]!)}/${file}`,
            text.replaceAll('MARK_SECRET', `MARK_SECRET_C${i}_`),
          ],
    ),
  )
const secretsIn = (files: Record<string, string>) => [
  ...new Set(
    Object.values(files).flatMap((text) => text.match(/MARK_SECRET\w*/g) ?? []),
  ),
]
const shared = "the shared packages' secrets"

const appOf = (host: Host): Record<string, string> => {
  const on = runsOn(host)
  return {
    ...packages,
    ...Object.assign({}, ...on.map((name) => caseFiles(names.indexOf(name)))),
    'src/entry.ts': `${on.map((name, i) => `import * as c${i} from './${slug(name)}/entry'`).join('\n')}
const read = (module: any, names: Array<string> = []) => () => [
  ...(module.read?.() ?? []),
  ...names.map((name) => module[name]),
]
export const cases: Record<string, () => Array<unknown>> = {
${on.map((name, i) => `  ${JSON.stringify(name)}: read(c${i}${cases[name]!.reexported ? `, ${JSON.stringify(cases[name]!.reexported)}` : ''}),`).join('\n')}
}
`,
  }
}

const script = `${describeValuePrelude}
return Object.fromEntries(
  Object.entries(entry.cases).map(([name, values]) => {
    try {
      return [name, values().map((value) => describeValue(value, 'MARK_SECRET'))]
    } catch (error) {
      return [name, ['throws: ' + String(error)]]
    }
  }),
)`

const client = {
  specifiers: ['private-sdk', 'other-sdk', 'private-config', 'db-lib'],
}
const importProtection: ImportProtectionOptions = { client, mockAccess: 'off' }

interface Outcome {
  reads: Record<string, Array<string>>
  /** Each case's secrets, and under `shared` the packages', found in the client (builds). */
  realCode?: Record<string, Array<string>>
}

const outcomes = new Map<Host, Promise<Outcome>>()
function outcomeOf(host: Host) {
  let outcome = outcomes.get(host)
  if (!outcome) {
    outcome = (async (): Promise<Outcome> => {
      if (host === 'vite dev' || host === reportingDev) {
        const server = await startBrowserProtectedDevServer(
          appOf(host),
          host === reportingDev ? { client } : importProtection,
        )
        const { result } = await runViteClient(server, '/src/entry.ts', script)
        return { reads: result as Outcome['reads'] }
      }
      const build = await buildStart({
        bundler: host === 'vite build' ? 'vite' : 'rsbuild',
        files: appOf(host),
        entry: 'src/entry.ts',
        start: { importProtection: { ...importProtection, behavior: 'mock' } },
      })
      const shipped = (files: Record<string, string>) =>
        secretsIn(files).filter(
          (secret) => build.client.where(secret) !== 'nowhere',
        )
      return {
        reads: (await build.client.run(script)).result as Outcome['reads'],
        realCode: Object.fromEntries([
          ...runsOn(host).map((name) => [
            name,
            shipped(caseFiles(names.indexOf(name))),
          ]),
          [shared, shipped(packages)],
        ]),
      }
    })()
    outcomes.set(host, outcome)
  }
  return outcome
}

describe.each(hosts)('%s, mock mode', (host) => {
  test.each(runsOn(host))('%s', async (name) => {
    const { reads, realCode } = await outcomeOf(host)
    expect({ read: reads[name], realCode: realCode?.[name] }).toEqual({
      read: cases[name]!.expected,
      realCode: realCode && [],
    })
  })
  test.runIf(host.endsWith(' build'))(shared, async () => {
    expect((await outcomeOf(host)).realCode?.[shared]).toEqual([])
  })
})
