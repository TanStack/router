import { describe, expect, it } from 'vitest'
import { expectNoProblems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { expectValidModules, head, holdsMarker, loadRoute } from './route-app'
import { readsImport, servedImports } from './served-code'

describe('route options', () => {
  it('are split when declared in a variable', async () => {
    const route = await loadRoute(
      `${head}import { fetchPosts } from './api'
function Posts() {
  return <ul data-mark="MARK_POSTS">{Route.useLoaderData().length}</ul>
}
const options = {
  loader: () => fetchPosts(),
  component: Posts,
}
export const Route = createFileRoute('/posts')(options)
`,
      {
        routeId: '/posts',
        files: { 'api.ts': `export const fetchPosts = () => ['a', 'b']\n` },
      },
    )
    expect(await route.isLazy('component')).toBe(true)
    // SPEC J2.5
    expect(
      (await route.eagerModules()).some((code) =>
        holdsMarker(code, 'MARK_POSTS'),
      ),
    ).toBe(false)
    expect(
      (await route.loadedBy('component')).some((code) =>
        holdsMarker(code, 'MARK_POSTS'),
      ),
    ).toBe(true)
    expect(
      (await route.loadedBy('component')).flatMap(servedImports),
    ).not.toContain('/api.ts')
    await expectValidModules(route)
    expect(await route.run('return renderRoute()')).toBe(
      '<ul data-mark="MARK_POSTS">2</ul>',
    )
  })

  // A leading comment belongs to the first statement, an import that loses a
  // name only the split component reads (the react-start and solid-start e2e
  // apps' root routes).
  it('are split when the route module starts with a comment before an import the component shares', async () => {
    const route = await loadRoute(
      `/// <reference types="vite/client" />
import { createFileRoute, useRouter } from '@tanstack/react-router'
function Page() {
  return <p data-mark="MARK_PAGE">{typeof useRouter()}</p>
}
export const Route = createFileRoute('/')({
  component: Page,
})
`,
    )
    expect(await route.isLazy('component')).toBe(true)
    await expectValidModules(route)
    expect(await route.run('return renderRoute()')).toBe(
      '<p data-mark="MARK_PAGE">object</p>',
    )
  })

  it.each([
    { option: 'errorComponent', value: false, cast: '' },
    { option: 'errorComponent', value: null, cast: '' },
    { option: 'pendingComponent', value: undefined, cast: '' },
    { option: 'component', value: undefined, cast: '' },
    { option: 'notFoundComponent', value: undefined, cast: '' },
    { option: 'loader', value: undefined, cast: '' },
    // (a TypeScript wrapper keeps it a fallback)
    { option: 'component', value: undefined, cast: 'as any' },
    { option: 'errorComponent', value: false, cast: 'as never' },
  ])(
    'keep $option: $value $cast as written',
    async ({ option, value, cast }) => {
      const route = await loadRoute(
        `${head}export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component'], ['errorComponent'], ['pendingComponent'], ['notFoundComponent']],
  ${option}: ${String(value)} ${cast},
  ${option === 'component' ? 'errorComponent' : 'component'}: () => <p>other</p>,
})
`,
      )
      await expectValidModules(route)
      expect(
        await route.run(`return {
  present: ${JSON.stringify(option)} in options,
  value: String(options[${JSON.stringify(option)}]),
  type: typeof options[${JSON.stringify(option)}],
}`),
      ).toEqual({ present: true, value: String(value), type: typeof value })
      expect(await route.isLazy(option)).toBe(false)
    },
  )

  it('keep working when literal and method options are grouped with a split option', async () => {
    const route =
      await loadRoute(`${head}export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader', 'component', 'errorComponent', 'pendingComponent', 'notFoundComponent']],
  loader() { return 'data' },
  component: () => <p>page</p>,
  errorComponent: false,
  pendingComponent: undefined,
  notFoundComponent: undefined,
})
`)
    await expectValidModules(route)
    expect(
      await route.run(`return [
  await render('component'),
  await (await load('loader'))(),
  options.errorComponent,
  String(options.pendingComponent),
  String(options.notFoundComponent),
]`),
    ).toEqual(['<p>page</p>', 'data', false, 'undefined', 'undefined'])
  })
})

// `defaultCodeSplitGroupings`: the loader and the pendingComponent, which
// render before the route's data arrives, stay in the route module.
it('split the component, errorComponent and notFoundComponent, each on its own, by default', async () => {
  const route =
    await loadRoute(`${head}export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>page</p>,
  errorComponent: () => <p>error</p>,
  notFoundComponent: () => <p>not found</p>,
  pendingComponent: () => <p>pending</p>,
})
`)
  const options = [
    'loader',
    'component',
    'errorComponent',
    'notFoundComponent',
    'pendingComponent',
  ]
  const lazy: Record<string, boolean> = {}
  for (const option of options) {
    lazy[option] = await route.isLazy(option)
  }
  expect(lazy).toEqual({
    loader: false,
    component: true,
    errorComponent: true,
    notFoundComponent: true,
    pendingComponent: false,
  })
  expect(await route.groups()).toEqual([
    ['component'],
    ['errorComponent'],
    ['notFoundComponent'],
  ])
})

describe('deleted options', () => {
  // A server route's only option is `server`, which Start deletes on the client.
  it('erase the only option together with its trailing comma', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => Response.json({ ok: true }),
    },
  },
})
`,
      { deleteNodes: ['server'], routeId: '/api/health' },
    )
    await expectValidModules(route)
    const { modules } = await route.modules()
    expect(modules.reference).not.toContain('handlers')
    expectNoProblems(await route.diagnostics())
  })

  // SPEC G16 through destructuring
  it('take with them a destructured binding only they read', async () => {
    const route = await loadRoute(
      `${head}import { secret } from './secret'
const config: Record<string, string | undefined> = { label: 'page' }
const { token = secret(), label } = config
export const Route = createFileRoute('/')({
  server: {
    handlers: {
      GET: () => new Response(String(token)),
    },
  },
  loader: () => label,
})
`,
      {
        deleteNodes: ['server'],
        files: { 'secret.ts': `export const secret = () => 'secret'\n` },
      },
    )
    await expectValidModules(route)
    expect(await route.run('return options.loader()')).toBe('page')
    expect(await route.requested()).not.toContain('/secret.ts')
  })

  // SPEC G16, J4.12: the var goes with its initialiser; the statement stays.
  it.each([
    ['an object pattern in a block', 'if (ready) { var { token } = secret() }'],
    ['an array pattern in a block', 'if (ready) { var [token] = secret() }'],
    ['a classic for initialiser', 'for (var token = secret(); false; ) {}'],
    ['a labelled statement', 'label: var token = secret()'],
    ['an unbraced if', 'if (ready) var token = secret()'],
  ])(
    'take with them a hoisted var only they read: %s',
    async (_name, statement) => {
      const route = await loadRoute(
        `${head}import { secret } from './secret'
const ready = true
${statement}
export const Route = createFileRoute('/')({
  server: {
    handlers: {
      GET: () => new Response(String(token)),
    },
  },
  loader: () => 'page',
})
`,
        {
          deleteNodes: ['server'],
          files: {
            'secret.ts': `export const secret = () => Object.assign(['secret'], { token: 'secret' })\n`,
          },
        },
      )
      await expectValidModules(route)
      expect(await route.run('return options.loader()')).toBe('page')
      expect(await route.requested()).not.toContain('/secret.ts')
    },
  )

  it.each([
    ['an annotation comment', ' // @__PURE__'],
    ['a no-break space', '\u00a0'],
  ])(
    'keep the line break before a declaration only they read after %s',
    async (_name, lineEnd) => {
      const route = await loadRoute(
        `${head}export const keep = 17${lineEnd}
const x = 2
export const Route = createFileRoute('/')({
  server: {
    handlers: {
      GET: () => new Response(String(x)),
    },
  },
  loader: () => keep,
})
`,
        { deleteNodes: ['server'] },
      )
      await expectValidModules(route)
      expect(await route.run('return options.loader()')).toBe(17)
    },
  )

  // Whether writing it changes something else (here the document) has no
  // syntactic answer.
  it('keep a top-level statement writing a binding only they read', async () => {
    const route = await loadRoute(
      `${head}const root = document.documentElement
root.dataset.caseTheme = 'dark'
export const Route = createFileRoute('/x')({
  component: () => <p>MARK_PAGE</p>,
  ssr: () => root.dataset.caseTheme === 'dark',
})
`,
      { routeId: '/x', deleteNodes: ['ssr'], fresh: true },
    )
    await expectValidModules(route)
    const [ssr, html, theme] = await route.run<[boolean, string, unknown]>(
      `const html = await renderRoute()
return ['ssr' in options, html, document.documentElement.dataset.caseTheme ?? null]`,
    )
    expect(ssr).toBe(false)
    expect(html).toContain('MARK_PAGE')
    expect(theme).toBe('dark')
  })
})

describe('route options given by reference', () => {
  const files = {
    'page.ts': `const Page = () => 'page'
export default Page
export const ErrorView = () => 'error'
export const Pending = () => 'pending'
export const loadData = () => 'data'
export const fallback = () => 'fallback'
`,
    'flags.ts': `export const isEnabled = true\n`,
  }
  const groupings = `[['loader'], ['component'], ['errorComponent'], ['pendingComponent']]`

  it.each([
    {
      name: 'imports',
      code: `import Page, { ErrorView, Pending, loadData } from './page'
export const Route = createFileRoute('/')({
  codeSplitGroupings: ${groupings},
  loader: () => loadData(),
  component: Page,
  errorComponent: ErrorView,
  pendingComponent: Pending,
})`,
      expected: {
        component: 'page',
        errorComponent: 'error',
        pendingComponent: 'pending',
      },
      loaded: 'data',
    },
    {
      name: 'a loader declared as a local function',
      code: `import Page, { loadData } from './page'
function load() {
  return loadData()
}
export const Route = createFileRoute('/')({
  codeSplitGroupings: ${groupings},
  loader: load,
  component: Page,
})`,
      expected: { component: 'page' },
      loaded: 'data',
    },
    {
      name: 'a loader calling a conditional',
      code: `import { isEnabled } from './flags'
import Page, { loadData, fallback } from './page'
export const Route = createFileRoute('/')({
  codeSplitGroupings: ${groupings},
  loader: () => (isEnabled ? loadData : fallback)(),
  component: Page,
})`,
      expected: { component: 'page' },
      loaded: 'data',
    },
  ])('split $name', async ({ code, expected, loaded }) => {
    const route = await loadRoute(`${head}${code}\n`, { files })
    await expectValidModules(route)
    expect(await route.requested()).not.toContain('/page.ts')
    const lazy = []
    for (const option of [...Object.keys(expected), 'loader']) {
      lazy.push(await route.isLazy(option))
    }
    expect(lazy).toEqual(lazy.map(() => true))
    expect(
      await route.run(`const rendered = {}
for (const option of ${JSON.stringify(Object.keys(expected))}) {
  rendered[option] = await render(option)
}
return { rendered, loaded: await options.loader() }`),
    ).toEqual({ rendered: expected, loaded })
  })

  it('load the module a split loader is imported from with the loader only', async () => {
    const route = await loadRoute(
      `${head}import { loadData } from './loader'
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: () => loadData(),
  component: () => <p>page</p>,
})
`,
      {
        files: {
          'log.ts': `export const log: Array<string> = []\n`,
          'loader.ts': `import { log } from './log'
log.push('./loader')
export const loadData = () => 'data'
`,
        },
      },
    )
    expect(
      await route.run(`const { log } = await app('log.ts')
const before = [...log]
return [before, await options.loader(), log]`),
    ).toEqual([[], 'data', ['./loader']])
    expect(await route.isLazy('loader')).toBe(true)
  })

  it('split a loader declared as a local function without a warning', async () => {
    const route = await loadRoute(`${head}function load() {
  return 'data'
}
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: load,
  component: () => <p>page</p>,
})
`)
    expect(await route.isLazy('loader')).toBe(true)
    expect(await route.run('return options.loader()')).toBe('data')
    await expectValidModules(route)
    expectNoProblems(await route.diagnostics())
  })
})

describe('route option values', () => {
  const files = {
    'imported.ts': `export const importedComponent = () => 'imported'\n`,
    'feature-flags.ts': `export const isEnabled = false\n`,
    'true-component.ts': `export default { Component: () => 'true', loader: () => 'true-loader' }\n`,
    'false-component.ts': `export const FalseComponent = () => 'false'
export const falseLoader = () => 'false-loader'
`,
  }

  it.each([
    {
      name: 'memo() of a local component',
      code: `import { memo } from 'react'
${head}export const Route = createFileRoute('/')({
  component: memo(Component),
})
function Component() {
  return <div>Component</div>
}`,
      rendered: '<div>Component</div>',
    },
    {
      name: 'React.memo() of a local component',
      code: `import React from 'react'
${head}export const Route = createFileRoute('/')({
  component: React.memo(Component),
})
function Component() {
  return <div>Component</div>
}`,
      rendered: '<div>Component</div>',
    },
    {
      name: 'React.memo() of an imported component',
      code: `import React from 'react'
${head}import { importedComponent } from './imported'
export const Route = createFileRoute('/')({
  component: React.memo(importedComponent),
})`,
      rendered: 'imported',
    },
    {
      name: 'a lowercase function declaration',
      code: `${head}export const Route = createFileRoute('/')({
  component,
  pendingComponent,
  errorComponent,
})
function component() {
  return <div>component</div>
}
function pendingComponent() {
  return <div>pending</div>
}
function errorComponent() {
  return <div>error</div>
}`,
      rendered: '<div>component</div>',
      others: {
        pendingComponent: '<div>pending</div>',
        errorComponent: '<div>error</div>',
      },
    },
    {
      name: 'a conditional expression',
      code: `${head}import { isEnabled } from './feature-flags'
import TrueImport from './true-component'
import { FalseComponent, falseLoader } from './false-component'
export const Route = createFileRoute('/posts')({
  component: isEnabled ? TrueImport.Component : FalseComponent,
  loader: isEnabled ? TrueImport.loader : falseLoader,
})`,
      rendered: 'false',
      loaded: 'false-loader',
      routeId: '/posts',
    },
  ])(
    'render when the component is $name',
    async ({ code, rendered, others = {}, loaded, routeId }) => {
      const route = await loadRoute(`${code}\n`, { files, routeId })
      await expectValidModules(route)
      expect(await route.isLazy('component')).toBe(true)
      expect(
        await route.run(`const others = {}
for (const option of ${JSON.stringify(Object.keys(others))}) {
  others[option] = await render(option)
}
return {
  rendered: await render('component'),
  others,
  loaded: ${loaded ? 'options.loader()' : 'undefined'},
}`),
      ).toEqual({ rendered, others, ...(loaded && { loaded }) })
    },
  )

  it('keep what only a conditional loader reads out of the split component', async () => {
    const route = await loadRoute(
      `${head}import { isEnabled } from './feature-flags'
import TrueImport from './true-component'
import { FalseComponent, falseLoader } from './false-component'
export const Route = createFileRoute('/posts')({
  component: isEnabled ? TrueImport.Component : FalseComponent,
  loader: isEnabled ? TrueImport.loader : falseLoader,
})
`,
      { files, routeId: '/posts' },
    )
    // SPEC J2.5 (an unused specifier of a module they need is free, §5.9)
    expect(
      (await route.loadedBy('component')).some((code) =>
        readsImport(code, '/false-component.ts', 'falseLoader'),
      ),
    ).toBe(false)
    expect(
      await route.run(`return [options.loader(), await render('component')]`),
    ).toEqual(['false-loader', 'false'])
  })

  it('take the CSS module only the split component reads with the component', async () => {
    const route = await loadRoute(
      `${head}import styles from './page.module.css'
export const Route = createFileRoute('/')({
  component: () => <p className={styles.title}>page</p>,
})
`,
      { files: { 'page.module.css': '.title { color: rgb(1, 2, 3); }\n' } },
    )
    await expectValidModules(route)
    expect(await route.requested()).not.toContain('/page.module.css')
    expect(
      (await route.loadedBy('component')).some((code) =>
        readsImport(code, '/page.module.css'),
      ),
    ).toBe(true)
    expect(await route.run(`return render('component')`)).toMatch(
      /^<p class="[^"]*title[^"]*">page<\/p>$/,
    )
  })

  it('split a component wrapped in `as`', async () => {
    const route = await loadRoute(`${head}function Page() {
  return <p>page</p>
}
export const Route = createFileRoute('/')({ component: Page as any })
`)
    await expectValidModules(route)
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>page</p>',
    })
  })

  it('created by a destructuring with defaults evaluate the call once', async () => {
    const route = await loadRoute(
      `${head}import { createBits } from './bits'
function defaultLoader() {
  return { message: 'default' }
}
function DefaultComponent() {
  return <div>Default</div>
}
const { component: MyComponent = DefaultComponent, loader = defaultLoader } =
  createBits()
export const Route = createFileRoute('/about')({
  component: MyComponent,
  loader,
})
`,
      {
        routeId: '/about',
        files: {
          'bits.ts': `export let calls = 0
export const createBits = () => {
  calls++
  return {
    component: () => 'About',
    loader: () => ({ message: 'hello' }),
  }
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  (await load('loader'))(),
  await render('component'),
  (await app('bits.ts')).calls,
]`),
    ).toEqual([{ message: 'hello' }, 'About', 1])
  })

  // #8623; state a method shares with a split option is one instance (#8504).
  it('written as methods keep working next to split options', async () => {
    const route = await loadRoute(`${head}const state = { count: 0 }
export const Route = createFileRoute('/')({
  loader() {
    state.count++
    return state
  },
  component() {
    return <div>component {state.count}</div>
  },
  errorComponent: () => <div>error</div>,
})
`)
    await expectValidModules(route)
    expect(await route.isLazy('errorComponent')).toBe(true)
    expect(
      await route.run(`return [
  options.loader().count,
  await render('component'),
  await render('errorComponent'),
]`),
    ).toEqual([1, '<div>component 1</div>', '<div>error</div>'])
  })

  // A method that stays is route-module code, as on `main`: `title` is no
  // shared name, and its copies are computed after `setLocale` ran.
  it('a staying method and a split option reading one initializer see the effect before it', async () => {
    const route = await loadRoute(
      `${head}import { format, setLocale } from './fmt'
setLocale('title: ')
const title = format('page')
export const Route = createFileRoute('/')({
  loader() {
    return title
  },
  component: () => <p>{title}</p>,
})
`,
      {
        files: {
          'fmt.ts': `let formatter: ((s: string) => string) | undefined
export const setLocale = (prefix: string) => {
  formatter = (s) => prefix + s
}
export const format = (s: string) => formatter!(s)
`,
        },
      },
    )
    expect(
      await route.run(`return [options.loader(), await render('component')]`),
    ).toEqual(['title: page', '<p>title: page</p>'])
  })

  // Spread and computed keys split on a best-effort basis; a string key is a
  // plain key.
  it.each([
    {
      name: 'a string key',
      code: `const C = () => <p>C</p>
export const Route = createFileRoute('/')({ 'component': C })`,
      split: true,
    },
    {
      name: 'a spread',
      code: `const base = { component: () => <p>C</p> }
export const Route = createFileRoute('/')({ ...base })`,
    },
    {
      name: 'a computed key',
      code: `const C = () => <p>C</p>
export const Route = createFileRoute('/')({ ['component']: C })`,
    },
  ])('render a component given through $name', async ({ code, split }) => {
    const route = await loadRoute(`${head}${code}\n`)
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>C</p>')
    if (split) {
      expect(await route.isLazy('component')).toBe(true)
    }
  })
})

// #8753: the handler splits as a function-valued loader does; the object stays
describe('a loader in object form', () => {
  const files = {
    'api.ts': `export const fetchPosts = () => ['a', 'b']\n`,
  }

  it.for([
    {
      name: 'an arrow function',
      loader: `{ staleReloadMode: 'blocking', handler: () => fetchPosts() }`,
    },
    {
      name: 'a method',
      loader: `{ async handler() { return fetchPosts() }, staleReloadMode: 'blocking' }`,
    },
  ])(
    'splits its handler, written as $name, and the route renders its data',
    async ({ loader }) => {
      const route = await loadRoute(
        `${head}import { fetchPosts } from './api'
function Posts() {
  return <ul>{Route.useLoaderData().length}</ul>
}
export const Route = createFileRoute('/posts')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: ${loader},
  component: Posts,
})
`,
        { routeId: '/posts', files },
      )
      expect(await route.isLazy('loader')).toBe(true)
      expect(await route.requested()).not.toContain('/api.ts')
      expect((await route.loadedBy('loader')).flatMap(servedImports)).toContain(
        '/api.ts',
      )
      await expectValidModules(route)
      expect(
        await route.run(`return {
  staleReloadMode: options.loader.staleReloadMode,
  rendered: await renderRoute(),
}`),
      ).toEqual({ staleReloadMode: 'blocking', rendered: '<ul>2</ul>' })
      expectNoProblems(await route.diagnostics())
    },
  )

  it('keeps a handler method that uses `this` in the route module, with a warning at the handler', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute('/posts')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: {
    handler() {
      return typeof this
    },
  },
  component: () => <p>{Route.useLoaderData()}</p>,
})
`,
      { routeId: '/posts' },
    )
    expect(await route.isLazy('loader')).toBe(false)
    expect(await route.run('return renderRoute()')).toBe('<p>undefined</p>')
    expectDiagnostic(await route.diagnostics(), {
      severity: 'warning',
      file: 'route.tsx',
      root: route.host.root,
      position: { line: 5, column: 5 },
      times: 1,
    })
  })
})

// A value the route already wraps (OQ13) stays as written: its `preload()`
// loads the module it imports.
describe('an option already lazy', () => {
  it('keeps a lazyRouteComponent whose preload loads its module', async () => {
    const route = await loadRoute(
      `import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: lazyRouteComponent(() => import('./heavy')),
})
`,
      {
        files: {
          'heavy.tsx': `;(globalThis as any).heavyLoaded = true
export default function Heavy() {
  return <p>heavy</p>
}
`,
        },
      },
    )
    expect(
      await route.run(`await options.component.preload()
return globalThis.heavyLoaded ?? false`),
    ).toBe(true)
  })
})

describe('route factories', () => {
  it('split a file route whose factory call has whitespace before its path', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute ('/x')({
  component: () => <p>spaced</p>,
})
`,
      { routeId: '/x' },
    )
    // The generator left the whitespace (the quote character is its, J1.2).
    expect(await route.host.dev.read('route.tsx')).toMatch(
      /createFileRoute \((['"`])\/x\1\)/,
    )
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>spaced</p>',
    })
  })

  it('keep a root route created with a context type valid when compiled for HMR', async () => {
    const route = await loadRoute(
      `import { createRootRouteWithContext } from '@tanstack/react-router'
type Ctx = { user: string }
export const Route = createRootRouteWithContext<Ctx>()({
  component: () => <p>root</p>,
})
`,
      { hmr: true },
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>root</p>')
  })

  it('keep a root route whose options read leaves of one declaration valid when compiled for HMR', async () => {
    const route = await loadRoute(
      `import { createRootRoute } from '@tanstack/react-router'
const getLayout = () => ({ Shell: () => <p>shell</p>, meta: 'meta' })
const { Shell, meta } = getLayout()
export const Route = createRootRoute({
  head: () => ({ meta: [{ title: meta }] }),
  component: () => <Shell />,
})
`,
      { hmr: true },
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>shell</p>')
  })
})

describe('option values the route module reassigns or shares', () => {
  it('share one regex literal between the route module and a split component', async () => {
    const route = await loadRoute(`${head}const re = /x/g
export const Route = createFileRoute('/')({
  loader: () => {
    re.lastIndex = 5
    return re.lastIndex
  },
  component: () => <p>{re.lastIndex}</p>,
})
`)
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`options.loader()
return render('component')`),
    ).toBe('<p>5</p>')
  })

  it('keep an exported let and its setter importable when a split component reads them', async () => {
    const route = await loadRoute(
      `${head}export let theme = 'light'
export const setTheme = (t: string) => {
  theme = t
}
export const Route = createFileRoute('/')({ component: () => <p>{theme}</p> })
`,
      {
        files: {
          'theme-consumer.ts': `import { theme, setTheme } from './route'
export const read = () => theme
export { setTheme }
`,
        },
      },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(
      await route.run(`const consumer = await app('theme-consumer.ts')
const before = consumer.read()
consumer.setTheme('dark')
return [before, consumer.read(), await render('component')]`),
    ).toEqual(['light', 'dark', '<p>dark</p>'])
  })
})

describe('deleteNodes, with route HMR', () => {
  // The removal spans what route HMR would hoist for React Refresh.
  it('removes a component option written as a method', async () => {
    const route = await loadRoute(
      `${head}import { readSecret } from './secret'
export const Route = createFileRoute('/')({ pendingComponent() { return <p>{readSecret()}</p> } })
`,
      {
        hmr: true,
        deleteNodes: ['pendingComponent'],
        files: {
          'secret.ts': `export const readSecret = () => 'MARK_SECRET'\n`,
        },
      },
    )
    await expectValidModules(route)
    expect(await route.run(`return 'pendingComponent' in options`)).toBe(false)
    expect((await route.eagerModules()).flatMap(servedImports)).not.toContain(
      '/secret.ts',
    )
  })
})
