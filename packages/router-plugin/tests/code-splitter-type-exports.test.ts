/**
 * Type-only exports of a route file are removed from what the splitter emits,
 * as `main` does: a Babel plugin after the router plugin (React Compiler)
 * parses every served module and rejects an export of a removed type import.
 */
import { expect, test } from 'vitest'
import babel from '@rolldown/plugin-babel'
// @ts-expect-error -- the preset ships no type declarations
import typescript from '@babel/preset-typescript'
import { expectNoProblems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { head, loadRoute } from './route-app'

/** The module the route files import: a value, a type, a label. */
const thing = `export const fetchThing = () => 'MARK_THING_DATA'
export type Thing = string
export type Shape = { s: string }
export const label = 'MARK_LABEL'
`

/** A route whose loader reads `fetchThing` and whose component splits. */
const route = (imports: string, exports: string) => `${head}${imports}
${exports}
export const Route = createFileRoute('/')({
  loader: (): Thing => fetchThing(),
  component: () => <p>MARK_PAGE</p>,
})
`

test.each([
  {
    name: '`export type { X }` of an inline type import',
    code: route(
      `import { fetchThing, type Thing } from './thing'`,
      'export type { Thing }',
    ),
    label: null,
  },
  {
    name: '`export { type X, y }` of an inline type import (y stays)',
    code: route(
      `import { fetchThing, label, type Thing } from './thing'`,
      'export { type Thing, label }',
    ),
    label: 'MARK_LABEL',
  },
  {
    name: '`export { type X, y }` with a `}` in a comment before its `;` (y stays)',
    code: route(
      `import { fetchThing, label, type Thing } from './thing'`,
      'export { type Thing, label } /* } */ ;',
    ),
    label: 'MARK_LABEL',
  },
  {
    name: '`export type { X } from` and `export { y, type X } from` (y stays)',
    code: route(
      `import { fetchThing } from './thing'
import type { Thing } from './thing'`,
      `export type { Shape } from './thing'
export { label, type Thing as Alias } from './thing'`,
    ),
    label: 'MARK_LABEL',
  },
])(
  'a route with $name serves through a Babel plugin after the router plugin',
  async ({ code, label }) => {
    const app = await loadRoute(code, {
      files: { 'thing.ts': thing },
      plugins: {
        after: [
          babel({
            presets: [[typescript, { allExtensions: true, isTSX: true }]],
          }),
        ],
      },
    })
    expect(await app.isLazy('component')).toBe(true)
    const [html, data, exported] = await app.run<[string, unknown, unknown]>(
      `return [await renderRoute(), await options.loader(), exports.label ?? null]`,
    )
    expect(html).toContain('MARK_PAGE')
    expect(data).toBe('MARK_THING_DATA')
    expect(exported).toBe(label)
    expectNoProblems(await app.diagnostics())
  },
)

/** `track(name)` records each call and returns a fresh object (`seen()`). */
const trackFile = `const calls: Array<string> = []
export function track(name: string) {
  calls.push(name)
  return { name }
}
export const seen = () => calls
`

// What only an overload signature names in a type leaves the route module,
// in a route nothing is split from.
test.each([
  {
    name: 'a parameterless overload exported by a specifier',
    code: `function read(): typeof sv
function read() { return 1 }
export { read }`,
    seen: [],
  },
  {
    name: 'an anonymous parameterless default overload',
    code: `export default function (): typeof sv
export default function () { return 1 }`,
    seen: [],
  },
  {
    // the control: the implementation reads the value
    name: 'a parameterless overload whose implementation reads the value',
    code: `function read(): typeof sv
function read() { return sv.name }
export { read }`,
    seen: ['sv'],
  },
])('$name', async ({ code, seen }) => {
  const loaded = await loadRoute(
    `${head}import { track } from './track'
const sv = track('sv')
${code}
export const Route = createFileRoute('/')({})
`,
    { files: { 'track.ts': trackFile } },
  )
  expect(
    await loaded.run(`const { seen } = await app('track.ts')
return seen()`),
  ).toEqual(seen)
})

// A dotted namespace with values is a value: a split component reading it
// gets it.
test('a split component reads a member of a dotted namespace', async () => {
  const loaded = await loadRoute(
    `${head}namespace N.M { export const a = 'MARK_DOTTED' }
export const Route = createFileRoute('/')({ component: () => <p>{N.M.a}</p> })
`,
  )
  expect(await loaded.renderLazy('component')).toEqual({
    lazy: true,
    html: '<p>MARK_DOTTED</p>',
  })
})
