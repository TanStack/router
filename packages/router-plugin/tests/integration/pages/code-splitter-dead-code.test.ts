/**
 * Dead code around split route options: what the route module keeps, what
 * moves into a chunk, and that every surviving effect runs once (SPEC J2.5,
 * J2.12, G1, G3). What an unused import leaves is judged in a production
 * build, after tree-shaking (§5.9).
 */
import { describe, expect, it } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectValidModules,
  head,
  holdsMarker,
  loadRoute,
  uncaughtErrors,
} from '../../route-app'

/** HMR rewrites the route options before dead code is removed. */
const hmrModes = [{ hmr: false }, { hmr: true }]

function appPackage(name: string, source: string) {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: './index.js',
    }),
    [`node_modules/${name}/index.js`]: source,
  }
}

/** A module recording what runs, in `calls` (read it with `app('calls.ts')`). */
const callsModule = { 'calls.ts': 'export const calls: Array<string> = []\n' }

describe('the reference module only drops code that splitting left unused', () => {
  describe.each(hmrModes)('imports, with hmr: $hmr', ({ hmr }) => {
    const sideModule = {
      ...callsModule,
      'side.tsx': `import { calls } from './calls'
calls.push('side')
export default function Side() { return <b>side</b> }
export const Named = () => 'named'
`,
    }
    async function loadThenRender(code: string) {
      const route = await loadRoute(code, { hmr, files: sideModule })
      const run =
        await route.runPage(`const loaded = [...(await app('calls.ts')).calls]
return { loaded, html: await render('component'), calls: [...(await app('calls.ts')).calls] }`)
      expect(uncaughtErrors(run)).toEqual([])
      await expectValidModules(route)
      return run.result
    }

    it('runs the module of an import only the split component reads when the component loads', async () => {
      expect(
        await loadThenRender(`${head}import Side from './side'
export const Route = createFileRoute('/')({ component: () => <p><Side /></p> })
`),
      ).toEqual({ loaded: [], html: '<p><b>side</b></p>', calls: ['side'] })
    })
  })

  // Source: babel-dead-code-elimination. Whether unused code is kept is free
  // (SPEC G8); every module stays valid.
  const unusedFunctions = `${head}function helper() { return 'helper' }
function unused() { return 'MARK_UNUSED_END' + helper() }
function ping(): number { return pong() + 'MARK_PING_END'.length }
function pong(): number { return ping() }
export const Route = createFileRoute('/')({ component: () => <p>{helper()}</p> })
`
  it('keeps the modules of unused functions, one calling a helper of the split component, valid', async () => {
    const route = await loadRoute(unusedFunctions)
    await expectValidModules(route)
    await expectValidModules(await loadRoute(unusedFunctions, { hmr: true }))
    expect(await route.run(`return render('component')`)).toBe('<p>helper</p>')
  })

  // Source: babel-dead-code-elimination
  it.each(hmrModes)(
    'moves mutually recursive helpers only the component uses, and their imports, out of the route module (hmr: $hmr)',
    async ({ hmr }) => {
      // Markers joined with another module's values: no compiler folds them
      const route = await loadRoute(
        `${head}import { dep } from './dep'
const ping = (n: number): number => (n > 0 ? pong(n - 1) : ('MARK_PING' + dep).length)
const pong = function (n: number): number { return n > 0 ? ping(n - 1) : dep ?? 'MARK_PONG' }
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{ping(3)}</p>,
})
`,
        { hmr, files: { 'dep.ts': `export const dep = 'dep'\n` } },
      )
      const eager = await route.eagerModules()
      expect(
        eager.filter((code) => holdsMarker(code, 'MARK_PING')),
      ).toHaveLength(0)
      expect(
        eager.filter((code) => holdsMarker(code, 'MARK_PONG')),
      ).toHaveLength(0)
      expect(await route.requested()).not.toContain('/dep.ts')
      const component = await route.loadedBy('component')
      expect(
        ['MARK_PING', 'MARK_PONG'].filter((marker) =>
          component.some((code) => holdsMarker(code, marker)),
        ),
      ).toEqual(['MARK_PING', 'MARK_PONG'])
      await expectValidModules(route)
      expect(await route.run(`return render('component')`)).toBe('<p>dep</p>')
    },
  )

  // Source: Next.js getStaticProps removal
  it('stops importing what only the split component reads from a module with an unused specifier', async () => {
    const route = await loadRoute(
      `${head}import { used, preUnused } from 'bar'
const b = function apples() { return 'MARK_APPLES ' + used }
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{b()}</p>,
})
`,
      {
        // Vite's watcher does not report files in node_modules
        fresh: true,
        files: appPackage(
          'bar',
          `export const used = 'used'\nexport const preUnused = 'unused'\n`,
        ),
      },
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe(
      '<p>MARK_APPLES used</p>',
    )
    // Whether it keeps loading `bar` is free (SPEC §5.9)
    expect((await route.production()).locate('MARK_APPLES').eager).toEqual([])
  })

  it('creates a store the split component shares once, next to a side effect nothing reads', async () => {
    const route = await loadRoute(
      `${head}import { createStore, track } from './store'
const store = createStore()
const stop = track(() => stop())
export const Route = createFileRoute('/')({
  beforeLoad: () => store.get(),
  component: () => <p>{store.get()}</p>,
})
`,
      {
        files: {
          'store.ts': `export const counts = { created: 0, tracked: 0 }
export const createStore = () => {
  const id = ++counts.created
  return { get: () => id }
}
export const track = (listener: () => void) => {
  counts.tracked++
  return listener
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const { counts } = await app('store.ts')
return [options.beforeLoad(), await render('component'), counts.created]`),
    ).toEqual([1, '<p>1</p>', 1])
  })

  // Source: React Router route-chunks-test.ts
  it('runs a top-level call once, with the route module, even when the chunks import its callee', async () => {
    const route = await loadRoute(
      `${head}import { shared } from './shared'
shared('top-level')
export const Route = createFileRoute('/')({
  component: () => <div>{shared('component')}</div>,
  errorComponent: () => <div>{shared('error')}</div>,
})
`,
      {
        files: {
          ...callsModule,
          'shared.ts': `import { calls } from './calls'
export const shared = (label: string) => {
  calls.push(label)
  return label
}
`,
        },
      },
    )
    expect(
      await route.run(`const { calls } = await app('calls.ts')
const loaded = [...calls]
const rendered = [await render('component'), await render('errorComponent')]
return [loaded, rendered, [...calls]]`),
    ).toEqual([
      ['top-level'],
      ['<div>component</div>', '<div>error</div>'],
      ['top-level', 'component', 'error'],
    ])
    await expectValidModules(route)
  })

  it('runs the initializer of a namespace no split option reads once, with the route module', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
namespace Unused { export const value = track('namespace') }
export const Route = createFileRoute('/')({
  component: () => <div>{track('component')}</div>,
})
`,
      {
        files: {
          ...callsModule,
          'track.ts': `import { calls } from './calls'
export const track = (label: string) => {
  calls.push(label)
  return label
}
`,
        },
      },
    )
    expect(
      await route.run(`const { calls } = await app('calls.ts')
const loaded = [...calls]
return [loaded, await render('component'), [...calls]]`),
    ).toEqual([
      ['namespace'],
      '<div>component</div>',
      ['namespace', 'component'],
    ])
  })

  // A binding only a type names is still live code
  it('runs a declaration only referenced from types in a route module compiled for HMR', async () => {
    const route = await loadRoute(
      `${head}import { registerAnalytics } from './analytics'
const analytics = registerAnalytics('/posts')
declare module './analytics' {
  interface Registry {
    posts: typeof analytics
  }
}
export const Route = createFileRoute('/posts')({
  component: () => <p>posts</p>,
})
`,
      {
        hmr: true,
        pluginOptions: { autoCodeSplitting: false },
        routeId: '/posts',
        files: {
          'analytics.ts': `export interface Registry {}
export const registered: Array<string> = []
export const registerAnalytics = (path: string) => registered.push(path)
`,
        },
      },
    )
    expect(
      await route.run(`return [...(await app('analytics.ts')).registered]`),
    ).toEqual(['/posts'])
    await expectValidModules(route)
  })
})

// Type arguments are erased: no reads of module bindings
it.each([
  { name: 'a function type', type: '(value: Item) => void' },
  { name: 'a constructor type', type: 'new (value: Item) => object' },
  { name: 'a method signature', type: '{ read(value: Item): void }' },
  { name: 'a generic function type', type: '<T extends Item>(value: T) => T' },
  {
    name: 'a conditional type with infer',
    type: 'Item extends Array<infer U> ? U : typeof item',
  },
])(
  'keeps a context created with $name as type argument working in the split component',
  async ({ type }) => {
    const route = await loadRoute(
      `${head}import { createContext } from './context'
type Item = { id: string }
const item: Item = { id: 'item' }
const Context = createContext<${type}>(null!)
export const Route = createFileRoute('/')({
  loader: () => item.id,
  component: () => <p>{String(Context.value)}</p>,
})
`,
      {
        files: {
          'context.ts': `export const counts = { created: 0 }
export const createContext = <T,>(value: T) => {
  counts.created++
  return { value }
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  options.loader(),
  await render('component'),
  (await app('context.ts')).counts.created,
]`),
    ).toEqual(['item', '<p>null</p>', 1])
  },
)

describe('code a split option needs moves with it', () => {
  // Source: Qwik optimizer, Turbopack tree-shaker
  it.each([
    {
      name: 'a compound component member assignment',
      setup: `function Card({ children }) { return <div>{children}</div> }
Card.Title = function Title() { return <h1>t</h1> }`,
      render: '<Card><Card.Title /></Card>',
      rendered: '<div><h1>t</h1></div>',
    },
    {
      name: 'a registry filled by a top-level call',
      setup: `const registry = new Map()
registry.set('a', 'A')`,
      render: `<p>{registry.get('a')}</p>`,
      rendered: '<p>A</p>',
    },
    {
      name: 'a compiled enum initializing a var',
      setup: `var Kind: any
;(function (Kind: any) {
  Kind['A'] = 'a'
})(Kind || (Kind = {}))`,
      render: '<p>{Kind.A}</p>',
      rendered: '<p>a</p>',
    },
  ])(
    'renders a split component that relies on $name',
    async ({ setup, render, rendered }) => {
      const code = `${head}${setup}
export const Route = createFileRoute('/')({
  component: () => ${render},
})
`
      const route = await loadRoute(code)
      await expectValidModules(route)
      expect(await route.run(`return render('component')`)).toBe(rendered)
    },
  )

  // Code already unused stays, with what it reads, as on `main` (R153)
  it('keeps the split component in the route module when an unused function renders it, as on main', async () => {
    const route = await loadRoute(
      `${head}import { heavy } from './heavy'
export const Route = createFileRoute('/')({
  component: Page,
})
function Page() {
  return <p>{heavy()}</p>
}
function Unused() {
  return <Page />
}
`,
      { files: { 'heavy.ts': `export const heavy = () => 'heavy'\n` } },
    )
    expect(await route.isLazy('component')).toBe(true)
    expect(await route.requested()).toContain('/heavy.ts')
    expect(await route.run(`return render('component')`)).toBe('<p>heavy</p>')
  })

  // Source: React Compiler fixtures
  it.each([
    { name: 'a call', initializer: 'track(id)' },
    { name: 'an optional call', initializer: 'track?.(id)' },
  ])(
    'keeps an unused local initialized by $name in a shared function',
    async ({ initializer }) => {
      const route = await loadRoute(
        `${head}import { track } from './track'
function useShared(id) {
  const unused = ${initializer}
  return id
}
export const Route = createFileRoute('/')({
  loader: () => useShared('loader'),
  component: () => <p>{useShared('component')}</p>,
})
`,
        {
          files: {
            ...callsModule,
            'track.ts': `import { calls } from './calls'
export const track = (label: string) => calls.push(label)
`,
          },
        },
      )
      expect(
        await route.run(`return [
  options.loader(),
  await render('component'),
  [...(await app('calls.ts')).calls],
]`),
      ).toEqual(['loader', '<p>component</p>', ['loader', 'component']])
    },
  )

  // Source: babel-dead-code-elimination
  it('keeps empty destructuring parameters of helpers moved into the chunk', async () => {
    const route =
      await loadRoute(`${head}function f(a: any, {}: any) { return a }
const g = (a: any, []: any) => a
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{f.length}{g.length}</p>,
})
`)
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>22</p>',
    })
  })

  // Source: React Router remove-exports-test.ts. Without a purity hint it may
  // also stay eager with one warning (J2.8).
  it('moves a component created by an IIFE with its dependencies, next to a helper the loader uses too', async () => {
    const route = await loadRoute(
      `${head}import { removedLib } from 'removed-lib'
import { keptLib } from 'kept-lib'
import { sharedLib } from 'shared-lib'
const sharedUtil = (value?: unknown) => sharedLib(value)
const removedUtil = () => sharedUtil(removedLib())
const keptUtil = () => sharedUtil(keptLib('MARK_KEPT_UTIL'))
const Page = (() => {
  const message = removedUtil()
  return () => <div>{String(message)}</div>
})()
export const Route = createFileRoute('/')({
  loader: () => keptUtil(),
  component: Page,
})
`,
      {
        fresh: true,
        files: {
          ...appPackage(
            'removed-lib',
            `export const removedLib = () => 'removed'\n`,
          ),
          ...appPackage('kept-lib', `export const keptLib = () => 'kept'\n`),
          ...appPackage(
            'shared-lib',
            `export const sharedLib = (value) => 'shared:' + value\n`,
          ),
        },
      },
    )
    await expectValidModules(route)
    if (await route.isLazy('component')) {
      expect(
        await route.run(
          `return performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname)`,
        ),
      ).not.toContainEqual(
        expect.stringContaining('/node_modules/removed-lib/'),
      )
      expect((await route.production()).locate('MARK_KEPT_UTIL').lazy).toEqual(
        [],
      )
    } else {
      expectDiagnostic(await route.diagnostics(), {
        severity: 'warning',
        file: 'route.tsx',
        root: route.host.root,
        times: 1,
      })
    }
    expect(
      await route.run(`return [options.loader(), await render('component')]`),
    ).toEqual(['shared:kept', '<div>shared:removed</div>'])
  })

  // Source: React Router route-chunks-test.ts, Next.js getStaticProps removal
  it.each([
    {
      name: 'plain declarators',
      declarations: `const Page = () => <div title="MARK_PAGE">{chunkMessage}</div>,
  main = 'MARK_MAIN ' + mainMessage`,
    },
    {
      name: 'destructured declarators',
      declarations: `const { Page } = { Page: () => <div title="MARK_PAGE">{chunkMessage}</div> },
  { main } = { main: 'MARK_MAIN ' + mainMessage }`,
    },
  ])(
    'gives each of the $name of one statement to the module that reads it',
    async ({ declarations }) => {
      const route = await loadRoute(
        `${head}import { chunkMessage, mainMessage } from './messages'
${declarations}
export const Route = createFileRoute('/')({
  loader: () => main,
  component: Page,
})
`,
        {
          files: {
            'messages.ts': `export const chunkMessage = 'chunk'\nexport const mainMessage = 'main'\n`,
          },
        },
      )
      const eager = await route.eagerModules()
      expect(eager.filter((code) => holdsMarker(code, 'MARK_PAGE'))).toEqual([])
      expect(eager.some((code) => holdsMarker(code, 'MARK_MAIN'))).toBe(true)
      const component = await route.loadedBy('component')
      expect(
        component.filter((code) => holdsMarker(code, 'MARK_MAIN')),
      ).toEqual([])
      expect(component.some((code) => holdsMarker(code, 'MARK_PAGE'))).toBe(
        true,
      )
      await expectValidModules(route)
      expect(
        await route.run(`return [options.loader(), await render('component')]`),
      ).toEqual(['MARK_MAIN main', '<div title="MARK_PAGE">chunk</div>'])
      // In a production build too (SPEC §5.9)
      const built = await route.production()
      expect({
        page: built.locate('MARK_PAGE').eager,
        main: built.locate('MARK_MAIN').lazy,
      }).toEqual({ page: [], main: [] })
    },
  )

  // Source: React Router route-chunks-test.ts
  it('keeps one component that a sibling declarator reads', async () => {
    const route = await loadRoute(
      `${head}import { sharedMessage, see } from './messages'
const Page = () => <div>{see(Page)}{sharedMessage}</div>,
  Preview = Page
export const Route = createFileRoute('/')({
  loader: () => Preview,
  component: Page,
})
`,
      {
        files: {
          'messages.ts': `export const sharedMessage = 'shared'
export const seen: Array<unknown> = []
export const see = (value: unknown) => {
  seen.push(value)
  return ''
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const html = await render('component')
const { seen } = await app('messages.ts')
return [html, seen.length, seen[0] === options.loader()]`),
    ).toEqual(['<div>shared</div>', 1, true])
  })
})

describe('var declarations nested in top-level statements', () => {
  it.each([
    {
      name: 'a for loop head',
      setup: 'for (var value = 0; value < 3; value++) {}',
      value: 3,
    },
    { name: 'a for-of head', setup: "for (var value of ['a']) {}", value: 'a' },
    {
      name: 'an if block',
      setup: "if (typeof window !== 'undefined') { var value = 'browser' }",
      value: 'browser',
    },
  ])(
    'give the loader and the component the value of a binding $name declares',
    async ({ setup, value }) => {
      const route = await loadRoute(`${head}${setup}
export const Route = createFileRoute('/')({
  loader: () => value,
  component: () => <div>{value}</div>,
})
`)
      await expectValidModules(route)
      expect(
        await route.run(`return [options.loader(), await render('component')]`),
      ).toEqual([value, `<div>${value}</div>`])
    },
  )

  it('stay exported when exported and read by the component', async () => {
    const route = await loadRoute(
      `${head}if (typeof window !== 'undefined') { var flag = 'browser' }
export { flag }
export const Route = createFileRoute('/')({
  component: () => <div>{flag}</div>,
})
`,
      { files: { 'importer.ts': `export { flag } from './route'\n` } },
    )
    await expectValidModules(route)
    expect(
      await route.run(
        `return [(await app('importer.ts')).flag, await render('component')]`,
      ),
    ).toEqual(['browser', '<div>browser</div>'])
  })

  // Source: babel-dead-code-elimination
  it('run once and give each option its value', async () => {
    const route = await loadRoute(
      `${head}import { compute, connect } from './lib'
if (typeof globalThis !== 'undefined') {
  var flag = compute()
}
for (var index = 0; index < 3; index++) {}
{
  var block = connect()
}
export const Route = createFileRoute('/')({
  loader: () => block,
  component: () => <p>{String(flag)}{index}</p>,
})
`,
      {
        files: {
          'lib.ts': `export const calls = { compute: 0, connect: 0 }
export const compute = () => {
  calls.compute++
  return 'flag'
}
export const connect = () => {
  calls.connect++
  return 'block'
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  options.loader(),
  await render('component'),
  { ...(await app('lib.ts')).calls },
]`),
    ).toEqual(['block', '<p>flag3</p>', { compute: 1, connect: 1 }])
  })
})

describe('robustness', () => {
  it('compiles a route with a long method chain', async () => {
    const chain = Array.from({ length: 200 }, (_, i) => `.add(${i})`).join('')
    const route = await loadRoute(
      `${head}import { builder } from './builder'
const schema = builder()${chain}
export const Route = createFileRoute('/')({
  loader: () => schema,
  component: () => <div>{String(schema)}</div>,
})
`,
      {
        files: {
          'builder.ts': `export const calls = { builder: 0, add: 0 }
export const schema = {
  add: () => {
    calls.add++
    return schema
  },
  toString: () => 'schema',
}
export const builder = () => {
  calls.builder++
  return schema
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const lib = await app('builder.ts')
return [
  options.loader() === lib.schema,
  await render('component'),
  { ...lib.calls },
]`),
    ).toEqual([true, '<div>schema</div>', { builder: 1, add: 200 }])
  })
})

describe('a statement starting with `;` in semicolon-free code', () => {
  it('runs after a declaration only a deleted option read', async () => {
    const route = await loadRoute(
      `${head}import { see } from './see'
see('first')
const headers = () => ({})
;(globalThis as any).marker = 'kept'
export const Route = createFileRoute('/')({
  headers,
  component: () => <p>{String((globalThis as any).marker)}</p>,
})
`,
      {
        files: { 'see.ts': 'export const see = (value: unknown) => value\n' },
        deleteNodes: ['headers'],
      },
    )
    await expectValidModules(route)
    expect(await route.run(`return await render('component')`)).toBe(
      '<p>kept</p>',
    )
  })

  it('moves with the split component it augments, after another augmentation', async () => {
    const route = await loadRoute(
      `${head}import { see } from './see'
function Page() {
  return <p>{(Page as any).title + (Page as any).suffix}</p>
}
;(Page as any).title = 'title'
see('between')
;(Page as any).suffix = '!'
export const Route = createFileRoute('/')({ component: Page })
`,
      {
        files: { 'see.ts': 'export const see = (value: unknown) => value\n' },
      },
    )
    await expectValidModules(route)
    expect(await route.run(`return await render('component')`)).toBe(
      '<p>title!</p>',
    )
  })
})
