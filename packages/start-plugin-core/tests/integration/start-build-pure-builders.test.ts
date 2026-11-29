/**
 * Start's builder chains that only split code reads load with the split chunk
 * that reads them, on the client and the server, and nothing is reported; a
 * builder shared by two split options or read by a server fn and split code
 * exists once.
 */
import { describe, expect, test } from 'vitest'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'

const tagging = (tag: string) =>
  `createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { tag: '${tag}' } }))`

const route = (
  path: string,
  declaration: string,
  component: string,
  imports = '',
) => `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn, createMiddleware, createServerFn } from '@tanstack/react-start'
import { makeSchema } from '../schema'
${imports}
${declaration}
export const Route = createFileRoute('/${path}')({
  validateSearch: makeSchema({ tab: 'string' }),
  component: () => ${component},
})
`

const files = {
  'src/router.tsx': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'entry.ts': 'export const ok = true\n',
  'src/schema.ts': 'export function makeSchema<T>(shape: T) { return shape }\n',
  'src/middleware.ts': `import { createMiddleware } from '@tanstack/react-start'
export function makeMiddleware(tag: string) {
  return ${tagging("' + tag + '")}
}
`,
  'src/routes/server-fn.tsx': route(
    'server-fn',
    `const getLabel = createServerFn()
  .middleware([${tagging('MARK_server-fn')}])
  .handler(async () => 'label')`,
    '<button onClick={() => getLabel()}>go</button>',
  ),
  'src/routes/middleware.tsx': route(
    'middleware',
    `const tagged = ${tagging('MARK_middleware')}
const run = createServerFn().middleware([tagged]).handler(async () => 1)`,
    '<button onClick={() => run()}>go</button>',
  ),
  'src/routes/isomorphic.tsx': route(
    'isomorphic',
    `const label = createIsomorphicFn()
  .server(() => 'SERVER_isomorphic')
  .client(() => 'MARK_isomorphic')`,
    '<p>{label()}</p>',
  ),
  'src/routes/shared.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { makeSchema } from '../schema'
const tagged = ${tagging('MARK_shared')}
const first = createServerFn().middleware([tagged]).handler(async () => 1)
const second = createServerFn().middleware([tagged]).handler(async () => 2)
export const Route = createFileRoute('/shared')({
  validateSearch: makeSchema({ tab: 'string' }),
  component: () => <button onClick={() => first()}>go</button>,
  errorComponent: () => <button onClick={() => second()}>retry</button>,
})
`,
  'src/routes/const-receiver.tsx': route(
    'const-receiver',
    `const base = createMiddleware({ type: 'function' })
const linked = base.client(({ next }) => next({ sendContext: { tag: 'MARK_const-receiver' } }))
const run = createServerFn().middleware([linked]).handler(async () => 1)`,
    '<button onClick={() => run()}>go</button>',
  ),
  'src/routes/impure.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { makeMiddleware } from '../middleware'
const run = createServerFn()
  .middleware([makeMiddleware('MARK_impure')])
  .handler(async () => 1)
export const Route = createFileRoute('/impure')({
  component: () => <button onClick={() => run()}>go</button>,
  errorComponent: () => <button onClick={() => run()}>retry</button>,
})
`,
}

const lazyPaths = [
  'server-fn',
  'middleware',
  'isomorphic',
  'shared',
  'const-receiver',
  'impure',
]

describe.each(startBundlers)('a %s client build', (bundler) => {
  test("loads Start's builder chains with the chunk that reads them, one instance each", async () => {
    const build = await buildStart({ bundler, files })
    const reported = build.client.warnings
    const warnings = (path: string) =>
      findDiagnostics(reported, {
        file: `src/routes/${path}.tsx`,
        root: build.root,
      })
    expect(
      Object.fromEntries(
        lazyPaths.map((path) => [
          path,
          findDiagnostics(build.ssr.warnings, {
            file: `src/routes/${path}.tsx`,
            root: build.root,
          }),
        ]),
      ),
    ).toEqual(Object.fromEntries(lazyPaths.map((path) => [path, []])))
    expect(build.ssr.where('SERVER_isomorphic')).toBe('lazy')
    // Rolldown emits a module two chunks import as its own chunk; Rspack copies
    // a small one into both under one module id.
    const holding = (marker: string) =>
      bundler === 'vite'
        ? build.client.chunks.filter((c) => c.code.includes(marker)).length
        : 1
    expect(
      Object.fromEntries(
        lazyPaths.map((path) => [
          path,
          {
            where: build.client.where(`MARK_${path}`),
            chunks: holding(`MARK_${path}`),
            warnings: warnings(path),
          },
        ]),
      ),
    ).toEqual(
      Object.fromEntries(
        lazyPaths.map((path) => [
          path,
          { where: 'lazy', chunks: 1, warnings: [] },
        ]),
      ),
    )
  })
})

describe.each(startBundlers)(
  'a %s client build of exported chains',
  (bundler) => {
    test('loads the server fns split code reads, each module importing the client stub itself', async () => {
      const build = await buildStart({
        bundler,
        files: {
          'src/router.tsx': files['src/router.tsx'],
          'entry.ts': `export { Panel } from './src/panel'\n`,
          'src/panel.tsx': `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
export const first = createServerFn().handler(() => 'first')
export const second = createServerFn().handler(() => 'second')
export function Panel() {
  return (
    <Hydrate when={interaction()}>
      <p data-first={first.url} data-second={second.url}>MARK_panel</p>
    </Hydrate>
  )
}
`,
          'src/routes/copied-fn.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
export const actions = { make: createServerFn().handler(() => 'made') }
export const Route = createFileRoute('/copied-fn')({
  component: () => <p data-url={actions.make.url}>MARK_copied-fn</p>,
})
`,
          'src/routes/two-exported.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
export const Route = createFileRoute('/two-exported')({
  component: Page,
})
export const first = createServerFn().handler(() => 'MARK_first')
export const second = createServerFn({ method: 'POST' }).handler(() => 'MARK_second')
function Page() {
  return <p data-first={first.url} data-second={second.url}>MARK_page</p>
}
`,
          'src/routes/with-kept.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
const kept = createServerFn().handler(() => 'kept')
const local = createServerFn().handler(() => 'local')
export const exported = createServerFn().handler(() => 'exported')
export const Route = createFileRoute('/with-kept')({
  loader: () => kept(),
  component: Page,
})
function Page() {
  return <p data-local={local.url} data-exported={exported.url}>MARK_with-kept</p>
}
`,
          'src/routes/two-chunks.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
const first = createServerFn().handler(() => 'first')
const second = createServerFn().handler(() => 'second')
export const Route = createFileRoute('/two-chunks')({
  component: () => <p data-url={first.url}>MARK_two-chunks</p>,
  errorComponent: () => <p data-url={second.url}>MARK_two-chunks-error</p>,
})
`,
        },
      })
      for (const marker of [
        'MARK_page',
        'MARK_with-kept',
        'MARK_two-chunks',
        'MARK_two-chunks-error',
        'MARK_panel',
        'MARK_copied-fn',
      ]) {
        expect(build.client.where(marker), marker).toBe('lazy')
      }
      for (const path of [
        'routes/two-exported',
        'routes/with-kept',
        'routes/two-chunks',
        'routes/copied-fn',
        'panel',
      ]) {
        expectNoDiagnostic(
          build.client.warnings,
          {
            file: `src/${path}.tsx`,
            root: build.root,
          },
          path,
        )
      }
    })
  },
)
const sending = `createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { via: 'MARK_nested' } }))`

const serverFiles = {
  'src/schema.ts': files['src/schema.ts'],
  'src/nested.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
export const lookups = {
  lookup: createServerFn()
    .middleware([${sending}])
    .handler(async ({ context }) => context.via),
}
`,
  'src/routes/identity.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { makeSchema } from '../schema'
const counted = createMiddleware({ type: 'function' }).server(({ next }) => {
  const runs = globalThis as { __runs?: number }
  runs.__runs = (runs.__runs ?? 0) + 1
  return next()
})
const wrapped = createMiddleware({ type: 'function' })
  .middleware([counted])
  .server(({ next }) => next())
const count = createServerFn()
  .middleware([counted, wrapped])
  .handler(async () => (globalThis as { __runs?: number }).__runs)
export const Route = createFileRoute('/identity')({
  validateSearch: makeSchema({ tab: 'string' }),
  loader: () => count(),
  component: () => <p>{'MARK_identity'}{typeof counted.options}</p>,
})
`,
  'src/routes/hoisted.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { makeSchema } from '../schema'
const tagged = createMiddleware({ type: 'function' }).server(({ next }) =>
  next({ context: { via: 'MARK_hoisted' } }),
)
const lookups = {
  lookup: createServerFn()
    .middleware([tagged])
    .handler(async ({ context }) => context.via),
}
export const Route = createFileRoute('/hoisted')({
  validateSearch: makeSchema({ tab: 'string' }),
  loader: () => lookups.lookup(),
  component: () => <p>{Route.useLoaderData()}</p>,
})
`,
  'client-entry.ts': `export { lookups } from './src/nested'
`,
  'ssr-entry.ts': `export { lookups } from './src/nested'
${callByIdExports}`,
}

describe.each(startBundlers)('a %s build', (bundler) => {
  test('runs a hoisted server fn whose options are a builder chain, and a shared middleware once per call', async () => {
    const build = await buildStart({
      bundler,
      files: serverFiles,
      entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
    })
    const url = (await build.client.run('return entry.lookups.lookup.url'))
      .result
    const { result } = await build.ssr.run(`${callByIdPrelude}
const runs = () => globalThis.__runs ?? 0
const lookup = await callById(serverFnId(${JSON.stringify(url)}))
const before = runs()
const page = await entry.startServerEntry.fetch(new Request('http://localhost/identity'))
const html = await page.text()
const counted = runs() - before
const hoisted = await entry.startServerEntry.fetch(new Request('http://localhost/hoisted'))
return {
  lookup,
  runs: counted,
  rendered: html.includes('MARK_identity'),
  hoisted: (await hoisted.text()).includes('MARK_hoisted'),
}`)
    expect(result).toEqual({
      lookup: 'MARK_nested',
      runs: 1,
      rendered: true,
      hoisted: true,
    })
  })
})
