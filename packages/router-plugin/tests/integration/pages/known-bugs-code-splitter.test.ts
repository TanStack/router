/**
 * Known code-splitter bugs of main (oracle/KNOWN-BUGS.md): module state shared
 * with split chunks, top-level code, page code left in the route module and
 * split route options. Each test asserts the correct behaviour.
 */

import { describe, expect, test } from 'vitest'
import { head, loadRoute } from '../../route-app'
import { servedImports } from '../../served-code'

/** `./state`: `calls` counts the calls of `init` and `register`. */
const stateFile = `export let calls = 0
export const init = <T>(value: T) => {
  calls++
  return value
}
export const register = (items: Array<string>) => {
  calls++
  items.push('item')
}
`

describe('module state shared with split chunks', () => {
  // main: a nested `var`, an enum or a namespace is not shared (ReferenceError
  // or one init per module).
  test.each([
    {
      name: 'a var in an if block',
      declaration: `if (globalThis) { var value = init(1) }
const read = () => value`,
    },
    {
      name: 'a var in a try block',
      declaration: `try { var value = init(1) } catch {}
const read = () => value`,
    },
    {
      name: 'an enum',
      declaration: `enum Value { One = init(1) }
const read = () => Value.One`,
    },
    {
      name: 'a namespace',
      declaration: `namespace Value { export const one = init(1) }
const read = () => Value.one`,
    },
  ])(
    'a binding declared by $name and read by the loader and the split component is initialized once',
    async ({ declaration }) => {
      const route = await loadRoute(
        `${head}import { init } from './state'
${declaration}
export const Route = createFileRoute('/')({
  loader: () => read(),
  component: () => <p>{read()}</p>,
})`,
        { files: { 'state.ts': stateFile } },
      )
      expect(
        await route.run(`return [
  options.loader(),
  await render('component'),
  (await app('state.ts')).calls,
]`),
      ).toEqual([1, '<p>1</p>', 1])
    },
  )

  // main: a top-level write stays in the route module when its binding moves
  // (the write throws, or runs too late).
  test.each<{
    name: string
    filename?: string
    setup: string
    loader: string
    component: string
    /** What the loader and the component give; none: they agree (one value). */
    expected?: Array<unknown>
    inits?: number
  }>([
    {
      name: 'a function (reassignment)',
      // JavaScript: TypeScript refuses an assignment to a function (TS2630).
      filename: 'route.jsx',
      setup: `function format() {
  return 'original'
}
format = () => 'reassigned'`,
      loader: 'format()',
      component: '() => <p>{format()}</p>',
      expected: ['reassigned', '<p>reassigned</p>'],
    },
    {
      name: 'a registry a shared store is created from (push)',
      setup: `import { init } from './state'
const plugins: Array<string> = []
plugins.push('auth')
const store = init({ plugins: [...plugins] })
plugins.push('late')`,
      loader: 'store.plugins.join()',
      component: '() => <p>{store.plugins.join()}</p>',
      // One store, created once (which plugins it holds is not checked)
      inits: 1,
    },
    {
      name: 'the split component (property assignment)',
      setup: `function Page() {
  return <div>{Page.displayName}</div>
}
Page.displayName = 'PageDisplay'`,
      loader: `'data'`,
      component: 'Page',
      expected: ['data', '<div>PageDisplay</div>'],
    },
    {
      name: 'lets only the split component reads (reassignments)',
      setup: `let plain = 'initial'
plain = 'assigned'
let compound = 1
compound += 1
let logical = ''
logical ||= 'logical'
let handler: (() => string) | undefined
handler ??= () => 'handler'
let swapped = () => 'original'
;[swapped] = [() => 'swapped']`,
      loader: `'data'`,
      component:
        "() => <p>{[plain, compound, logical, handler!(), swapped()].join(' ')}</p>",
      expected: ['data', '<p>assigned 2 logical handler swapped</p>'],
    },
    {
      name: 'a var assigned before its declaration',
      setup: `value = 'assigned'
var value: string`,
      loader: `'data'`,
      component: '() => <p>{value}</p>',
      expected: ['data', '<p>assigned</p>'],
    },
    {
      // JavaScript: TypeScript refuses an assignment to a function (TS2630).
      name: 'a function declaration assigned before its declaration',
      filename: 'route.jsx',
      setup: `value = () => 'reassigned'
function value() {
  return 'declared'
}`,
      loader: `'data'`,
      component: '() => <p>{value()}</p>',
      expected: ['data', '<p>reassigned</p>'],
    },
  ])(
    'top-level writes to $name stay with the binding they write',
    async ({ filename, setup, loader, component, expected, inits = 0 }) => {
      const route = await loadRoute(
        `${head}${setup}
export const Route = createFileRoute('/')({
  loader: () => ${loader},
  component: ${component},
})`,
        { filename, files: { 'state.ts': stateFile } },
      )
      const [loaded, html, calls] = await route.run<Array<unknown>>(`return [
  options.loader(),
  await render('component'),
  (await app('state.ts')).calls,
]`)
      expect([loaded, html, calls]).toEqual([
        ...(expected ?? [loaded, `<p>${String(loaded)}</p>`]),
        inits,
      ])
    },
  )

  // main: a declaration the route module keeps (for another of its bindings,
  // or read only as a JSX member tag) is copied into the chunk: two instances.
  test.each([
    {
      name: 'an array destructuring with an unreferenced binding',
      declaration: `const [unused, value] = init(['unused', 'value'])`,
      render: '{value}',
      html: '<p>value</p>',
    },
    {
      name: 'the loader, when the component renders it as a JSX member tag',
      declaration: `const ui = init({ Box: () => <b>box</b> })`,
      options: `  loader: () => typeof ui.Box,\n`,
      render: '<ui.Box />',
      html: '<p><b>box</b></p>',
    },
  ])(
    'module state that the reference module keeps for $name is initialized once',
    async ({ declaration, options = '', render, html }) => {
      const route = await loadRoute(
        `${head}import { init, register } from './state'
${declaration}
export const Route = createFileRoute('/')({
${options}  component: () => <p>${render}</p>,
})`,
        { files: { 'state.ts': stateFile } },
      )
      expect(
        await route.run(
          `return [await render('component'), (await app('state.ts')).calls]`,
        ),
      ).toEqual([html, 1])
    },
  )

  // main: every split chunk copies the top-level statements nothing
  // references (an `if`, an unused declaration, a call reading a module-level
  // binding), so their side effects run again per chunk.
  test.each([
    {
      name: 'an if statement',
      effect: `if (typeof globalThis === 'object') {
  track()
}`,
    },
    {
      name: 'a member initializer of an unused enum',
      effect: `enum Unused {
  Value = track(),
}`,
    },
    {
      name: 'an unused reassigned let',
      effect: `let label = track()
label = 'reassigned'`,
    },
    {
      name: 'a call spreading a module-level array',
      effect: `const names = ['a', 'b']
track(...names)`,
    },
    {
      name: 'a call reading a module-level function',
      effect: `function widget() {}
track(widget)`,
    },
    { name: 'a call reading an import', effect: 'track(subscribe)' },
    { name: 'a call with literal arguments', effect: `track('a', 'b')` },
  ])(
    'an unreferenced top-level side effect ($name) runs once, with the route module',
    async ({ effect }) => {
      const route = await loadRoute(
        `${head}import { subscribe, track } from './effects'
${effect}
export const Route = createFileRoute('/')({
  component: () => <p>index</p>,
  errorComponent: () => <p>error</p>,
})`,
        {
          files: {
            'effects.ts': `export let calls = 0
export const track = (..._args: Array<unknown>) => calls++
export const subscribe = (listener: () => unknown) => {
  calls++
  return listener
}
`,
          },
        },
      )
      // Both chunks loaded, and the effect ran once, with the route module.
      expect(
        await route.run(`const effects = await app('effects.ts')
const callsBeforeChunks = effects.calls
const rendered = [await render('component'), await render('errorComponent')]
return [rendered, callsBeforeChunks, effects.calls]`),
      ).toEqual([['<p>index</p>', '<p>error</p>'], 1, 1])
    },
  )

  // main: as above, every split chunk keeps `export * from './lib'`.
  test('split chunks do not re-export a module-level export *, which importers of the route file still get', async () => {
    const route = await loadRoute(
      `${head}export * from './lib'
export const Route = createFileRoute('/')({
  component: () => <p>index</p>,
})`,
      {
        files: {
          'lib.ts': `export const x = 1\n`,
          // A real importer of a re-exported name (SPEC G9, J2.4)
          'importer.ts': `import { x } from './route'\nexport const v = x\n`,
        },
      },
    )
    const { reExported, rendered } = await route.run<{
      reExported: number
      rendered: string
    }>(`return {
  reExported: (await app('importer.ts')).v,
  rendered: await render('component'),
}`)
    expect({
      reExported,
      rendered,
      // SPEC J2.5: the component's chunk does not depend on `./lib`
      componentRequestsLib: (await route.loadedBy('component')).some((code) =>
        servedImports(code).includes('/lib.ts'),
      ),
    }).toEqual({
      reExported: 1,
      rendered: '<p>index</p>',
      componentRequestsLib: false,
    })
  })

  // main: an ambient `declare const` is shared as a module binding: the shared
  // module exports a name TypeScript erases (missing export).
  test('an ambient declare const read by the loader and the split component stays a global', async () => {
    const route = await loadRoute(`${head}declare const APP_VERSION: string
export const Route = createFileRoute('/')({
  loader: () => APP_VERSION,
  component: () => <p>{APP_VERSION}</p>,
})`)
    expect(
      await route.run(`return [options.loader(), await render('component')]`, {
        before: `globalThis.APP_VERSION = '1.0'`,
      }),
    ).toEqual(['1.0', '<p>1.0</p>'])
  })
})

/** `./init`: `init` returns its argument and records it in `calls`. */
const initFile = `export const calls: Array<unknown> = []
export const init = (value: unknown) => {
  calls.push(value)
  return value
}
`

describe('top-level code nothing reads at runtime', () => {
  // main: the route HMR compiler (splitting off) drops a declaration only an
  // exported type alias reads, with its initializer's side effect.
  test('the initializer of a declaration only an exported type alias reads runs when a route module compiled for HMR loads', async () => {
    const route = await loadRoute(
      `${head}import { init } from './init'
const analytics = init('analytics')
export type Analytics = typeof analytics
export const Route = createFileRoute('/')({
  component: () => <p>component</p>,
})
`,
      {
        // The composed plugin's route HMR plugin compiles it in dev
        pluginOptions: { autoCodeSplitting: false },
        files: { 'init.ts': initFile },
      },
    )
    expect(await route.run(`return (await app('init.ts')).calls`)).toEqual([
      'analytics',
    ])
  })
})

describe('page code left in the route module', () => {
  /** Whether `./heavy` loads with the route module, and what the component renders. */
  async function splitComponent(code: string) {
    const route = await loadRoute(code, {
      files: { 'heavy.ts': `export const heavy = () => 'heavy'\n` },
    })
    return {
      heavyLoadsEagerly: (await route.requested()).includes('/heavy.ts'),
      rendered: await route.run(`return render('component')`),
    }
  }

  // main: page code only the split component needs stays in the route module
  // next to a type of the same name or a second `var` declaration.
  test.each([
    {
      name: 'a type of the same name',
      code: `type Panel = 'a' | 'b'
export type Settings = { panel: Panel }
function Panel() {
  return <div>{heavy()}</div>
}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <Panel />,
})`,
      rendered: '<div>heavy</div>',
    },
    {
      name: 'a redeclared var',
      code: `var load = 'first'
var load = heavy()
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{load}</p>,
})`,
      rendered: '<p>heavy</p>',
    },
  ])(
    'a split component and its imports leave the route module next to $name',
    async ({ code, rendered }) => {
      expect(
        await splitComponent(`${head}import { heavy } from './heavy'
${code}
`),
      ).toEqual({ heavyLoadsEagerly: false, rendered })
    },
  )
})

describe('split route options', () => {
  // main: a split loader in object form fails to build. The router reads its
  // other keys (`staleReloadMode`) from the route options.
  test.each([
    {
      name: 'what the handler and the split component each read',
      code: `import { createStore, createTheme } from './store'
const store = createStore()
const theme = createTheme()
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: { handler: () => store.get(), staleReloadMode: 'blocking' },
  component: () => <div>{theme.color}</div>,
})`,
      expected: {
        loaded: 'stored',
        staleReloadMode: 'blocking',
        rendered: '<div>red</div>',
        created: { store: 1, theme: 1, config: 0 },
      },
    },
    {
      name: 'what another key of the loader object and the split component read',
      code: `import { createConfig } from './store'
const config = createConfig()
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: { handler: () => 1, staleReloadMode: config.mode },
  component: () => <div>{config.mode}</div>,
})`,
      expected: {
        loaded: 1,
        staleReloadMode: 'background',
        rendered: '<div>background</div>',
        created: { store: 0, theme: 0, config: 1 },
      },
    },
  ])(
    'a split loader in object form keeps $name working, created once',
    async ({ code, expected }) => {
      const route = await loadRoute(`${head}${code}\n`, {
        files: {
          'store.ts': `export const created = { store: 0, theme: 0, config: 0 }
export const createStore = () => {
  created.store++
  return { get: () => 'stored' }
}
export const createTheme = () => {
  created.theme++
  return { color: 'red' }
}
export const createConfig = () => {
  created.config++
  return { mode: 'background' }
}
`,
        },
      })
      expect(
        await route.run(`
// The handler of a loader, in object form or not, split or not
const loader = options.loader
const handler = typeof loader === 'function' ? loader : loader.handler
return {
  loaded: await handler(),
  staleReloadMode: options.loader.staleReloadMode,
  rendered: await render('component'),
  created: (await app('store.ts')).created,
}`),
      ).toEqual(expected)
    },
  )
})
