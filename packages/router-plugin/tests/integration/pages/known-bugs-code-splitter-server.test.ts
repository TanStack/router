/**
 * Known code-splitter bugs of main (oracle/KNOWN-BUGS.md): code that reads a
 * split binding, side-effect imports, server-only route options on the client
 * and look-alike route factories. Each test asserts the correct behaviour.
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticsOf,
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectValidModules,
  head,
  holdsMarker,
  loadRoute,
} from '../../route-app'
import type { RouteApp, RouteAppOptions } from '../../route-app'

/** Whether the dev server warned naming the route file (J2.8; wording free). */
async function reportsNotSplit(route: RouteApp) {
  return (
    findDiagnostics(await route.diagnostics(), {
      severity: 'warning',
      file: route.url.slice(1),
      root: route.host.root,
    }).length > 0
  )
}

describe('code that reads a split binding', () => {
  // main: the route module loses the declaration of a split binding other
  // code there reads ("Page is not defined"). Leaving `Page` unsplit is a fix
  // only if the user is told, in production too (SPEC J2.8, G5).
  test.each([
    {
      name: 'an exported object',
      exports: 'export const meta = { fn: Page }',
      imported: 'meta',
      read: 'value.fn',
    },
    {
      name: 'an exported function',
      exports: 'export function Preview() { return <Page /> }',
      imported: 'Preview',
    },
    {
      name: 'a default export',
      exports: 'export default wrap(Page)',
      imported: 'default',
    },
    {
      name: 'an export list',
      exports: 'export { Page }',
      imported: 'Page',
    },
    {
      name: 'an export alias',
      exports: 'export { Page as View }',
      imported: 'View',
    },
    {
      name: 'a default export by specifier',
      exports: 'export { Page as default }',
      imported: 'default',
    },
  ])(
    'a split component that $name reads renders from both',
    async ({ exports, imported, read = 'value' }) => {
      const route = await loadRoute(
        `${head}import { wrap } from './wrap'
function Page() {
  return <p>page</p>
}
${exports}
export const Route = createFileRoute('/')({ component: Page })
`,
        {
          files: {
            'wrap.ts': `export const wrap = <T,>(component: T) => component\n`,
            'importer.ts': `export { ${imported} as value } from './route'\n`,
          },
        },
      )
      expect({
        rendered: await route.run(`const rendered = await render('component')
const { value } = await app('importer.ts')
return [rendered, await renderComponent(${read})]`),
        splitOrReported:
          (await route.isLazy('component')) || (await reportsNotSplit(route)),
      }).toEqual({
        rendered: ['<p>page</p>', '<p>page</p>'],
        splitOrReported: true,
      })
    },
  )

  // main: as above, for a function module-level code registers. Like main's
  // chunk, the chunk copying `Page` re-runs the registration: two registries.
  test('a split component renders through a function module-level code registers', async () => {
    const route = await loadRoute(
      `${head}import { createRegistry, subscribe } from './subscribe'
const registry = createRegistry()
function Page() {
  return <p>page</p>
}
function Preview() {
  return <Page />
}
registry.set('preview', Preview)
export const Route = createFileRoute('/')({
  component: Page,
  loader: () => registry.get('preview')(),
})
`,
      {
        files: {
          'subscribe.ts': `export const runs = { registries: 0, sets: 0, subscribes: 0 }
export const createRegistry = () => {
  runs.registries++
  const map = new Map<string, any>()
  return {
    get: (name: string) => map.get(name),
    set: (name: string, value: unknown) => {
      runs.sets++
      map.set(name, value)
    },
  }
}
export const subscribe = (callback: (name: string) => void) => {
  runs.subscribes++
  callback('preview')
}
`,
        },
      },
    )
    expect(
      await route.run(`// The loader returns the element \`Preview\` renders
const element = options.loader()
const loaded = await renderComponent(() => element)
const rendered = await render('component')
return [loaded, rendered, { ...(await app('subscribe.ts')).runs }]`),
    ).toEqual([
      '<p>page</p>',
      '<p>page</p>',
      { registries: 2, sets: 2, subscribes: 0 },
    ])
  })

  // main: as above, for an unsplit option naming the split component.
  test('a component read by a split and an unsplit option renders from both', async () => {
    const route =
      await loadRoute(`${head}export const Route = createFileRoute('/')({
  component: Page,
  pendingComponent: Page,
})
function Page() {
  return <p>{typeof Route}</p>
}
`)
    expect(
      await route.run(
        `return [await render('pendingComponent'), await render('component')]`,
      ),
    ).toEqual(['<p>object</p>', '<p>object</p>'])
  })

  // main: as above, for an imported component: the import is removed (#8914).
  test.each([
    {
      form: 'a named import, component and pendingComponent',
      importLine: `import { Page } from './page'`,
      options: ['component', 'pendingComponent'],
    },
    {
      form: 'a default import, component and pendingComponent',
      importLine: `import Page from './page'`,
      options: ['component', 'pendingComponent'],
    },
    {
      form: 'a named import, pendingComponent and errorComponent',
      importLine: `import { Page } from './page'`,
      options: ['pendingComponent', 'errorComponent'],
    },
  ])(
    'an imported component read by a split and an unsplit option renders from both ($form)',
    async ({ importLine, options }) => {
      const route = await loadRoute(
        `${head}${importLine}
export const Route = createFileRoute('/')({
${options.map((option) => `  ${option}: Page,\n`).join('')}})
`,
        {
          files: {
            'page.tsx': `export function Page() {
  return <p>page</p>
}
export default Page
`,
          },
        },
      )
      expect(
        await route.run(
          `return [${options.map((option) => `await render('${option}')`).join(', ')}]`,
        ),
      ).toEqual(['<p>page</p>', '<p>page</p>'])
    },
  )

  // main: as above, read with `typeof`: no error, the option sees
  // `'undefined'`.
  test('an unsplit option that reads the split component with typeof sees a function', async () => {
    const route =
      await loadRoute(`${head}export const Route = createFileRoute('/')({
  component: Page,
  beforeLoad: () => typeof Page,
})
function Page() {
  return <p>{typeof Route}</p>
}
`)
    expect(
      await route.run(
        `return [options.beforeLoad(), await render('component')]`,
      ),
    ).toEqual(['function', '<p>object</p>'])
  })

  // main: as above, for a top-level call reading the split component (the
  // chunk copies the call, as main's does).
  test('a split component that a top-level call reads renders from both', async () => {
    const route = await loadRoute(
      `${head}import { register } from './registry'
function Page() {
  return <div>page</div>
}
export const Route = createFileRoute('/')({ component: Page })
register(Page)
`,
      {
        files: {
          'registry.ts': `export const registered: Array<unknown> = []
export const register = (component: unknown) => {
  registered.push(component)
}
`,
        },
      },
    )
    expect(
      await route.run(`const rendered = await render('component')
const { registered } = await app('registry.ts')
const fromRegistry = []
for (const component of registered) fromRegistry.push(await renderComponent(component))
return [[...new Set(fromRegistry)], rendered]`),
    ).toEqual([['<div>page</div>'], '<div>page</div>'])
  })

  // main: the import of an imported split binding is removed though other
  // code reads it.
  test('an imported split component that head() reads renders, and head() reads it', async () => {
    const route = await loadRoute(
      `${head}import { PostsPage } from './posts-page'
export const Route = createFileRoute('/posts')({
  component: PostsPage,
  head: () => ({ meta: [{ title: PostsPage.title }] }),
})
`,
      {
        routeId: '/posts',
        files: {
          'posts-page.ts': `export const PostsPage = Object.assign(() => 'posts', {
  title: 'Posts',
})
`,
        },
      },
    )
    expect(
      await route.run(`return [options.head(), await render('component')]`),
    ).toEqual([{ meta: [{ title: 'Posts' }] }, 'posts'])
  })

  // main: as above, for an exported component rendering it, used by a real
  // importer (SPEC G9, J2.4, J4.13).
  test('an imported split errorComponent that an exported component renders works for an importer', async () => {
    const route = await loadRoute(
      `import { ErrorComponent, createFileRoute } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
export const Route = createFileRoute('/posts/$postId')({
  loader: ({ params: { postId } }) => postId,
  errorComponent: ErrorComponent,
  component: PostComponent,
})
export function PostErrorComponent({ error }: ErrorComponentProps) {
  return <ErrorComponent error={error} />
}
function PostComponent() {
  return <h4>post</h4>
}
`,
      {
        routeId: '/posts/$postId',
        files: {
          'importer.ts': `export { PostErrorComponent } from './route'\n`,
        },
      },
    )
    const [routeError, imported, component] = await route.run<
      Array<string>
    >(`const error = new Error('boom')
const routeError = await render('errorComponent', { error })
const { PostErrorComponent } = await app('importer.ts')
return [
  routeError,
  await renderComponent(PostErrorComponent, { error }),
  await render('component'),
]`)
    expect(routeError).toContain('boom')
    expect([imported, component]).toEqual([routeError, '<h4>post</h4>'])
  })

  // main: as above, for a pendingComponent split by custom groupings.
  test('an imported pendingComponent split by custom groupings renders, and an unsplit option renders it', async () => {
    const route = await loadRoute(
      `${head}import { Spinner } from './spinner'
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['component'], ['pendingComponent']],
  pendingComponent: Spinner,
  errorComponent: () => <div><Spinner /></div>,
  component: () => <p>page</p>,
})
`,
      { files: { 'spinner.ts': `export const Spinner = () => 'spin'\n` } },
    )
    expect(
      await route.run(
        `return [await render('errorComponent'), await render('pendingComponent')]`,
      ),
    ).toEqual(['<div>spin</div>', 'spin'])
  })
})

describe('side-effect imports', () => {
  /** `./setup` and `./Page` record in `./log` when they run. */
  const recordingModules = {
    'log.ts': `export const log: Array<string> = []\n`,
    'setup.ts': `import { log } from './log'
log.push('./setup')
export const ready = true
`,
    'Page.ts': `import { log } from './log'
log.push('./Page')
export const Page = () => 'page'
`,
  }

  /** What ran when the route module loaded, then what the component renders. */
  const loadThenRender = `const ran = [...(await app('log.ts')).log]
return [ran, await render('component')]`

  test('a side-effect import runs when the route module loads', async () => {
    const route = await loadRoute(
      `${head}import './setup'
import { Page } from './Page'
export const Route = createFileRoute('/')({ component: Page })
`,
      { files: recordingModules },
    )
    expect(await route.run(loadThenRender)).toEqual([['./setup'], 'page'])
  })

  // main: `import './Page'` is removed with the split `Page`'s import.
  test("a side-effect import of the split component's module runs when the route module loads", async () => {
    const route = await loadRoute(
      `${head}import './Page'
import { Page } from './Page'
export const Route = createFileRoute('/')({ component: Page })
`,
      { files: recordingModules },
    )
    expect(await route.run(loadThenRender)).toEqual([['./Page'], 'page'])
  })
})

describe('server-only route options on the client', () => {
  /** Start's client configuration of the code splitter. */
  const deleteNodes: NonNullable<RouteAppOptions['deleteNodes']> = [
    'ssr',
    'server',
    'headers',
  ]
  const clientFiles = {
    'secret-db.ts': `export const db = {
  flag: () => true,
  all: () => [],
  headers: () => ({}),
}
`,
    'opts.ts': `export const makeOpts = <T,>(options: T) => options\n`,
  }

  /** Whether triggering every option requests `./secret-db`, the server-only options left, what renders. */
  async function clientRoute(route: RouteApp) {
    return route.run(`for (const option of Object.keys(options)) await trigger(option)
return {
  serverRequested: (await requested()).includes('/secret-db.ts'),
  serverOptions: ${JSON.stringify(deleteNodes)}.filter((key) => key in options),
  rendered: await render('component'),
}`)
  }

  const loadForClient = (code: string, options: RouteAppOptions = {}) =>
    loadRoute(code, { deleteNodes, files: clientFiles, ...options })

  const stripped = {
    serverRequested: false,
    serverOptions: [],
    rendered: '<p>x</p>',
  }

  const serverOptions = `  ssr: () => db.flag(),
  server: { handlers: { GET: () => db.all() } },
  headers: () => db.headers(),
  component: () => <p>x</p>,`

  test.each([
    {
      name: 'a file route',
      code: `${head}import { db } from './secret-db'
export const Route = createFileRoute('/')({
${serverOptions}
})`,
    },
    {
      name: 'a root route',
      code: `import { createRootRoute } from '@tanstack/react-router'
import { db } from './secret-db'
export const Route = createRootRoute({
${serverOptions}
})`,
    },
    {
      name: 'a root route with context',
      code: `import { createRootRouteWithContext } from '@tanstack/react-router'
import { db } from './secret-db'
export const Route = createRootRouteWithContext<{ user: string }>()({
${serverOptions}
})`,
    },
  ])(
    'server-only options of $name written as properties are removed with their imports',
    async ({ code }) => {
      expect(await clientRoute(await loadForClient(code))).toEqual(stripped)
    },
  )

  test('server-only options of a Solid file route written as properties are removed with their imports', async () => {
    const route = await loadForClient(
      `import { createFileRoute } from '@tanstack/solid-router'
import { db } from './secret-db'
export const Route = createFileRoute('/')({
  ssr: () => db.flag('MARK_SSR_CODE'),
  server: { handlers: { GET: () => db.all('MARK_SERVER_CODE') } },
  headers: () => db.headers('MARK_HEADERS_CODE'),
  component: () => <p data-mark="MARK_COMPONENT_CODE">x</p>,
})`,
      {
        targetFramework: 'solid',
        files: {
          ...clientFiles,
          'secret-db.ts': `export const db = {
  flag: (_marker: string) => true,
  all: (_marker: string) => [],
  headers: (_marker: string) => ({}),
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(await clientRoute(route)).toEqual({
      ...stripped,
      rendered: '<p data-mark="MARK_COMPONENT_CODE">x</p>',
    })
    const { modules } = await route.modules()
    expect(
      Object.entries(modules).flatMap(([label, code]) =>
        ['MARK_SSR_CODE', 'MARK_SERVER_CODE', 'MARK_HEADERS_CODE']
          .filter((marker) => holdsMarker(code, marker))
          .map((marker) => `${label}: ${marker}`),
      ),
    ).toEqual([])
    // ... while what the component loads holds the component's code
    expect(
      (await route.loadedBy('component')).some((code) =>
        holdsMarker(code, 'MARK_COMPONENT_CODE'),
      ),
    ).toBe(true)
  })

  test('server-only options stay without deleteNodes', async () => {
    const route = await loadRoute(
      `${head}import { db } from './secret-db'
export const Route = createFileRoute('/')({
${serverOptions}
})`,
      { files: clientFiles },
    )
    expect(
      await route.run(
        `return [${JSON.stringify(deleteNodes)}.filter((key) => key in options), options.ssr()]`,
      ),
    ).toEqual([deleteNodes, true])
  })

  // main: a server-only option written as a method is kept with its imports
  // (docs: `selective-ssr.md` promise `ssr` is stripped).
  test.each([
    'ssr() { return db.flag() }',
    'async ssr() { return db.flag() }',
    'headers() { return db.headers() }',
  ])(
    'a server-only option written as a method is removed with its imports (%s)',
    async (option) => {
      const route = await loadForClient(`${head}import { db } from './secret-db'
export const Route = createFileRoute('/')({
  ${option},
  component: () => <p>x</p>,
})`)
      expect(await clientRoute(route)).toEqual(stripped)
    },
  )

  // main: a computed server-only key is kept, silently. Refusing the route,
  // naming the file, is a fix too (SPEC J2.8).
  test('a server-only option given through a computed key is removed, or the route is refused', async () => {
    const route = await loadForClient(
      `${head}import { db } from './secret-db'
export const Route = createFileRoute('/')({
  ['server']: { handlers: { GET: () => db.all() } },
  component: () => <p>x</p>,
})`,
    )
    let result
    try {
      result = await clientRoute(route)
    } catch (error) {
      // A refusal names the route file, on any channel
      const compiled = await route.transform().then(
        () => [],
        (compileError: unknown) => diagnosticsOf(compileError),
      )
      expectDiagnostic(
        [
          ...diagnosticsOf(error),
          ...compiled,
          ...problems(await route.diagnostics()),
        ],
        {
          severity: 'error',
          file: 'route.tsx',
          root: route.host.root,
        },
      )
      return
    }
    expect(result).toEqual(stripped)
  })

  // What the compiler can't read builds and warns: the server code is the
  // user's responsibility.
  test.each([
    {
      name: 'a spread',
      code: `const serverOptions = { server: { handlers: { GET: () => db.all() } } }
export const Route = createFileRoute('/')({
  ...serverOptions,
  component: () => <p>x</p>,
})`,
    },
    {
      name: 'a call',
      code: `import { makeOpts } from './opts'
export const Route = createFileRoute('/')(
  makeOpts({
    server: { handlers: { GET: () => db.all() } },
    component: () => <p>x</p>,
  }),
)`,
    },
  ])(
    'a server-only option given through $name stays, and the user is told so',
    async ({ code }) => {
      const route = await loadForClient(
        `${head}import { db } from './secret-db'\n${code}`,
      )
      expect(await clientRoute(route)).toEqual({
        serverRequested: true,
        serverOptions: ['server'],
        rendered: '<p>x</p>',
      })
      expect(
        findDiagnostics(await route.diagnostics(), {
          severity: 'warning',
          file: route.url.slice(1),
          root: route.host.root,
        }).map((d) => d.text),
      ).toEqual(
        expect.arrayContaining([
          expect.stringContaining('ships to the client'),
        ]),
      )
    },
  )

  // main: options wrapped in a cast keep their server-only options. Written
  // in the file, so they must be removed (build canary:
  // integration/known-bugs-code-splitter-client-output.test.ts).
  test.each(['as never', 'as any', 'satisfies object'])(
    'a server-only option of options wrapped in `%s` is removed with its imports',
    async (cast) => {
      const route = await loadForClient(`${head}import { db } from './secret-db'
export const Route = createFileRoute('/')({
  server: { handlers: { GET: () => db.all() } },
  component: () => <p>x</p>,
} ${cast})`)
      expect(await clientRoute(route)).toEqual(stripped)
    },
  )
})

describe('look-alike route factories', () => {
  // main: a local `createFileRoute` is split as the route's factory, and its
  // component loses its declaration. Only the call bound to `Route` is the
  // route's (SPEC J2.1, G15).
  test('a local factory shadowing createFileRoute in a route file keeps its own semantics', async () => {
    const route = await loadRoute(`${head}function LocalWidget() {
  return <p>local widget</p>
}
function localWidget() {
  const createFileRoute =
    (path: string) =>
    (options: { loader: () => string; component: () => unknown }) => ({
      path,
      options,
    })
  return createFileRoute('/local-widget')({
    loader: () => 'local data',
    component: LocalWidget,
  })
}
export const widget = localWidget()
export const Route = createFileRoute('/')({
  component: () => <p>page</p>,
})
`)
    const [path, loaded, preload, ...rendered] = await route.run<
      Array<unknown>
    >(`const { widget } = exports
return [
  widget.path,
  widget.options.loader(),
  'preload' in widget.options.component,
  await renderComponent(widget.options.component),
  await render('component'),
]`)
    expect([path, loaded, preload]).toEqual([
      '/local-widget',
      'local data',
      false,
    ])
    expect(rendered).toEqual(['<p>local widget</p>', '<p>page</p>'])
  })
})
