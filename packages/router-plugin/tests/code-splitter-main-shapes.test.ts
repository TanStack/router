/**
 * Route splitting does what main's splitter does wherever main's output works
 * (R153): the option values it splits, what an exported option value does,
 * and one instance of module state however many options read it.
 */
import { describe, expect, it } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { expectValidModules, head, loadRoute } from './route-app'

/** `track(name)` records each call and returns a fresh object (`seen()`). */
const trackFile = `const calls: Array<string> = []
export function track(name: string) {
  calls.push(name)
  return { name }
}
export const seen = () => calls
`

const pageFile = `export function Page() { return <p>page</p> }
export default function DefaultPage() { return <p>page</p> }
`

describe('option values main splits', () => {
  it.each([
    { name: 'an arrow function', decls: '', value: '() => <p>page</p>' },
    {
      name: 'a function expression',
      decls: '',
      value: 'function Page() { return <p>page</p> }',
    },
    {
      name: 'a function declaration',
      decls: 'function Page() { return <p>page</p> }',
      value: 'Page',
    },
    {
      name: 'a const',
      decls: 'const Page = () => <p>page</p>',
      value: 'Page',
    },
    {
      name: 'a name of a destructuring',
      decls: 'const { Page } = { Page: () => <p>page</p> }',
      value: 'Page',
    },
    {
      name: 'a named import',
      decls: "import { Page } from './page'",
      value: 'Page',
    },
    {
      name: 'a default import',
      decls: "import DefaultPage from './page'",
      value: 'DefaultPage',
    },
    {
      name: 'a call',
      decls: "import { memo } from 'react'\nconst Inner = () => <p>page</p>",
      value: 'memo(Inner)',
    },
    {
      name: 'a conditional',
      decls: 'const Page = () => <p>page</p>\nconst Other = () => null',
      value: 'Math.random() < 2 ? Page : Other',
    },
    {
      name: 'a cast',
      decls: 'const Page = () => <p>page</p>',
      value: 'Page as any',
    },
  ])('splits $name and renders it', async ({ decls, value }) => {
    const route = await loadRoute(
      `${head}${decls}
export const Route = createFileRoute('/')({ component: ${value} })
`,
      { files: { 'page.tsx': pageFile } },
    )
    await expectValidModules(route)
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>page</p>',
    })
  })

  // (SPEC §2.1: the chunk imports the route file by a specifier holding the `'`)
  it("splits the component of a route file with a ' in its name and renders it", async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute("/what's-new")({ component: () => <p>new</p> })
`,
      { filename: "what's-new.tsx", routeId: "/what's-new" },
    )
    await expectValidModules(route)
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>new</p>',
    })
  })

  it('splits a loader given as an imported function, which loads its data', async () => {
    const route = await loadRoute(
      `${head}import { fetchData } from './data'
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: fetchData,
  component: () => <p>page</p>,
})
`,
      {
        files: {
          'data.ts': `export async function fetchData() {\n  return ['a', 'b']\n}\n`,
        },
      },
    )
    await expectValidModules(route)
    expect(await route.isLazy('loader')).toBe(true)
    expect(await route.run(`return options.loader()`)).toEqual(['a', 'b'])
  })

  // Values main's chunk compile cannot take: the route works, split or not.
  it.each([
    {
      name: 'a member of a local object',
      decls: 'const pages = { Page: () => <p>page</p> }',
      value: 'pages.Page',
    },
    {
      name: 'a namespace member',
      decls: "import * as pages from './page'",
      value: 'pages.Page',
    },
    {
      name: 'a value in a satisfies expression',
      decls: 'const Page = () => <p>page</p>',
      value: 'Page satisfies unknown',
    },
    {
      name: 'a sequence',
      decls: 'const Page = () => <p>page</p>',
      value: '(0, Page)',
    },
    {
      name: 'a name of an array pattern',
      decls: 'const [Page] = [() => <p>page</p>]',
      value: 'Page',
    },
    {
      name: 'a call holding JSX',
      decls: "import { memo } from 'react'",
      value: 'memo(() => <p>page</p>)',
    },
  ])('renders $name', async ({ decls, value }) => {
    const route = await loadRoute(
      `${head}${decls}
export const Route = createFileRoute('/')({ component: ${value} })
`,
      { files: { 'page.tsx': pageFile } },
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>page</p>')
  })
})

describe('exported option values', () => {
  it.each([
    'export function Page() { return <p>page</p> }',
    'export const Page = () => <p>page</p>',
    'export default function Page() { return <p>page</p> }',
  ])(
    'keeps %s in the route module, the one instance importers get, and warns once',
    async (decl) => {
      // A server of its own: the compiler warns once per file and run
      const route = await loadRoute(
        `${head}${decl}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: () => <p>error</p>,
})
`,
        { fresh: true },
      )
      await expectValidModules(route)
      expect(await route.isLazy('component')).toBe(false)
      expect(await route.isLazy('errorComponent')).toBe(true)
      expect(
        await route.run(
          `return [options.component === (exports.Page ?? exports.default), await render('component')]`,
        ),
      ).toEqual([true, '<p>page</p>'])
      expectDiagnostic(await route.diagnostics(), {
        severity: 'warning',
        file: route.url.slice(1),
        root: route.host.root,
        times: 1,
      })
    },
  )

  it('splits a component reading an exported const, which stays one instance', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
export const config = track('config')
export const Route = createFileRoute('/')({
  component: () => <p>{config.name}</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const html = await render('component')
const { seen } = await app('track.ts')
return [html, seen()]`),
    ).toEqual(['<p>config</p>', ['config']])
  })
})

describe('module state the options read', () => {
  it('creates a value two split options read once', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
const store = track('store')
export const Route = createFileRoute('/')({
  component: () => <p>{store.name}</p>,
  errorComponent: () => <p>{store.name}!</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(await route.isLazy('errorComponent')).toBe(true)
    expect(
      await route.run(`const page = await render('component')
const error = await render('errorComponent')
const { seen } = await app('track.ts')
return [page, error, seen()]`),
    ).toEqual(['<p>store</p>', '<p>store!</p>', ['store']])
  })

  it('creates a value an option that stays and a split option read once', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
const store = track('store')
export const Route = createFileRoute('/')({
  loader: () => store,
  component: () => <p>{store.name}</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const loaded = await options.loader()
const html = await render('component')
const { seen } = await app('track.ts')
return [html, seen(), loaded.name]`),
    ).toEqual(['<p>store</p>', ['store'], 'store'])
  })

  it('creates a helper a staying loader and the split component share, and the state it reads, once', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
const prefix = track('prefix')
function title(n: number) {
  return \`\${prefix.name} \${n}\`
}
export const Route = createFileRoute('/')({
  loader: () => title(1),
  component: () => <p>{title(2)}</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const loaded = await options.loader()
const html = await render('component')
const { seen } = await app('track.ts')
return [loaded, html, seen()]`),
    ).toEqual(['prefix 1', '<p>prefix 2</p>', ['prefix']])
  })

  it('moves a value only the split component reads into its chunk, its initialiser included', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
const label = track('label')
export const Route = createFileRoute('/')({
  component: () => <p>{label.name}</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const { seen } = await app('track.ts')
const before = [...seen()]
const html = await render('component')
return [before, html, seen()]`),
    ).toEqual([[], '<p>label</p>', ['label']])
  })

  // a dead store (`b = …` with nothing reading `b`) stays in the route module
  // only, as main's chunk drops it; a write to what the component reads goes
  // with the chunk's copy
  it.each([
    {
      name: 'runs an assignment of a `let` nothing reads once',
      source: `let a = 'a'
let b = a
b = track('b').name`,
      value: 'a',
      seen: [['b'], ['b']],
    },
    {
      name: 'runs an increment of a `let` the component reads in its chunk too',
      source: `let a = 0
a++`,
      value: '1',
      seen: [[], []],
    },
  ])('$name', async ({ source, value, seen }) => {
    const route = await loadRoute(
      `${head}import { track } from './track'
${source}
export const Route = createFileRoute('/')({
  component: () => <p>{a}</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const { seen } = await app('track.ts')
const atLoad = [...seen()]
const html = await render('component')
return [atLoad, html, seen()]`),
    ).toEqual([seen[0], `<p>${value}</p>`, seen[1]])
  })

  it('keeps the statement after a declaration that loses a declarator and has no semicolon its own', async () => {
    const route = await loadRoute(
      `${head}let rows: Array<number> = [], label: string | undefined
[1, 2].forEach((n) => rows.push(n))
export const getRows = () => rows
export const Route = createFileRoute('/')({
  component: () => <p>{typeof label}</p>,
})
`,
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [exports.getRows(), await render('component')]`),
    ).toEqual([[1, 2], '<p>undefined</p>'])
  })

  // code already unused stays in the route module only (main's chunks each
  // run a copy again)
  it('keeps a declaration nothing reads in the route module only (better than `main`: runs once)', async () => {
    const route = await loadRoute(
      `${head}import { track } from './track'
const unused = track('unused')
export const Route = createFileRoute('/')({
  component: () => <p>page</p>,
})
`,
      { files: { 'track.ts': trackFile } },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const { seen } = await app('track.ts')
const atLoad = [...seen()]
await render('component')
return [atLoad, seen()]`),
    ).toEqual([['unused'], ['unused']])
  })

  it('runs a declaration nothing reads once when the route module and two chunks load (better than `main`: runs once)', async () => {
    const route = await loadRoute(
      `${head}import { register } from './register'
const unused = register('x')
function Unused() { return <p>{register('fn').name}</p> }
export const Route = createFileRoute('/')({
  component: () => <p>page</p>,
  errorComponent: () => <p>error</p>,
})
`,
      {
        files: {
          'register.ts': `const calls: Array<string> = []
export function register(name: string) {
  calls.push(name)
  return { name }
}
export const seen = () => calls
`,
        },
      },
    )
    await expectValidModules(route)
    expect([
      await route.isLazy('component'),
      await route.isLazy('errorComponent'),
    ]).toEqual([true, true])
    expect(
      await route.run(`const { seen } = await app('register.ts')
const atLoad = [...seen()]
const page = await render('component')
const error = await render('errorComponent')
return [atLoad, page, error, seen()]`),
    ).toEqual([['x'], '<p>page</p>', '<p>error</p>', ['x']])
  })

  it('keeps an import specifier nothing reads: its module runs when the route module loads', async () => {
    const route = await loadRoute(
      `${head}import { setup } from './polyfill'
export const Route = createFileRoute('/')({
  component: () => <p>page</p>,
})
`,
      {
        files: {
          'track.ts': trackFile,
          'polyfill.ts': `import { track } from './track'
track('polyfill')
export function setup() {}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const { seen } = await app('track.ts')
return seen()`),
    ).toEqual(['polyfill'])
  })

  const polyfill = `;(globalThis as any).__poly = 'poly'\nexport {}\n`
  const seen = `const seen: string = (globalThis as any).__poly ?? 'none'\n`
  const rows: Array<{
    name: string
    route: string
    files: Record<string, string>
    shown: string
  }> = [
    // the shared module has the bare import too, in source order
    {
      name: 'runs a bare import before the module a shared declaration reads, as written',
      route: `import { make } from './make'
const cfg = make()
function Page() {
  return <p>{cfg.k}</p>
}
export const Route = createFileRoute('/')({
  loader: () => cfg.k,
  component: Page,
})
`,
      files: {
        'make.ts': `${seen}export function make() {
  return { k: seen }
}
`,
      },
      shown: '<p>poly</p>',
    },
    // the same when the route module only re-exports a shared name
    {
      name: 'runs a bare import before an import the route module keeps, when it only re-exports a shared name',
      route: `import { helper } from './helper'
export const LIMIT = 10
function Page() {
  return <p>{LIMIT}</p>
}
function Err() {
  return <b>{LIMIT}</b>
}
export const Route = createFileRoute('/')({
  loader: () => helper(),
  component: Page,
  errorComponent: Err,
})
`,
      files: {
        'helper.ts': `${seen}export function helper() {
  return seen
}
`,
      },
      shown: '<p>10</p>',
    },
  ]
  for (const c of rows) {
    it(c.name, async () => {
      const route = await loadRoute(`${head}import './polyfill'\n${c.route}`, {
        files: {
          'polyfill.ts': polyfill,
          ...c.files,
        },
      })
      await expectValidModules(route)
      expect(await route.isLazy('component')).toBe(true)
      expect(
        await route.run(`return [options.loader(), await render('component')]`),
      ).toEqual(['poly', c.shown])
    })
  }
})
