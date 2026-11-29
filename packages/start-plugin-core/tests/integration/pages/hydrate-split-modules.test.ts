import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { parseSync } from 'vite'
import {
  expectMapsTo,
  positionAt,
  tokenOffsets,
} from '@tanstack/compiler-test-utils/source-maps'
import { closeAfterAll } from '../../file-end'
import {
  compileError,
  expectCompileError,
  serverOnlyModule,
} from '../../regression-helpers'
import {
  createHydrateHost,
  createSolidHost,
  editableFiles,
  expectHydratedCleanly,
  expectRenderedThroughChunks,
  expectRendersLikeSource,
  lazyCode,
  renderClient,
  renderServer,
  renderSource,
  servedWithMap,
  startEditHost,
  withoutHydrationIds,
} from '../../render'
import type { HydrateHost, SolidHost } from '../../render'
import type { SourceMapInput } from '@tanstack/compiler-test-utils/source-maps'

// `<Hydrate>` children move into split code the client loads on demand; the
// server renders them inline without the client-only `fallback`. Both render
// like the source. Where the split code lives is free (SPEC §5.3).

let hosts: HydrateHost
const openHosts = closeAfterAll()
beforeAll(async () => {
  hosts = await openHosts(() => createHydrateHost())
})
let solidHost: SolidHost
const openSolidHost = closeAfterAll()
beforeAll(async () => {
  solidHost = await openSolidHost(() => createSolidHost())
})

/** The directives a served module starts with, past what Vite's dev server prepends. */
function sourceDirectives(code: string) {
  const { program } = parseSync('served.js', code, { sourceType: 'module' })
  const directives: Array<string> = []
  for (const statement of program.body) {
    const text = code.slice(statement.start, statement.end)
    if (
      statement.type === 'ImportDeclaration' ||
      (statement.type === 'ExpressionStatement' &&
        /^import\.meta\.hot\s*=/.test(text)) ||
      (statement.type === 'VariableDeclaration' &&
        text.includes('__vite__cjsImport'))
    ) {
      continue
    }
    if (
      statement.type === 'ExpressionStatement' &&
      statement.expression.type === 'Literal' &&
      typeof statement.expression.value === 'string'
    ) {
      directives.push(statement.expression.value)
      continue
    }
    break
  }
  return directives
}

const head = `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
`

describe('the parent module', () => {
  const widgetPage = `${head}import { visible } from '@tanstack/react-start/hydration'
import { FallbackPane } from './widgets'
import { Chart } from './chart'
import { formatValue } from './format'
const chartTitle = formatValue('Revenue')
export function Page() {
  return <Hydrate when={visible()} fallback={<FallbackPane />}><Chart title={chartTitle} /></Hydrate>
}`
  const widgetFiles = {
    './widgets': `export const FallbackPane = () => <aside>fallback</aside>`,
    './chart': `export const Chart = ({ title }) => <figure>{title}</figure>`,
    './format': `export function formatValue(value) {
  globalThis.__formatCalls = (globalThis.__formatCalls ?? 0) + 1
  return value + '!'
}`,
  }

  test('client: modules and bindings only the split children use are not needed before the chunk loads', async () => {
    const { client } = await expectRendersLikeSource(hosts, widgetPage, {
      files: widgetFiles,
      setup: `globalThis.__formatCalls = 0
export const cleanup = ['__formatCalls']`,
      script: 'return globalThis.__formatCalls',
    })
    expect(client.html).toContain('<figure>Revenue!</figure>')
    expect(client.loaded).not.toContain('./chart')
    expect(client.lazy).toContain('./chart')
    expect(client.result).toBe(1)
  })

  // Their order, and whether the split chunk repeats them, is free (SPEC §5.5, J5.9).
  test('client: the directives stay in the prologue of the parent module', async () => {
    const client = await renderClient(
      hosts,
      `'use client'
'use strict'
${head}import { Chart } from './chart'
export function Page() {
  return <Hydrate when={load()}><Chart /></Hydrate>
}`,
      { files: { './chart': `export const Chart = () => <p>chart</p>` } },
    )
    expectHydratedCleanly(client)
    expect(sourceDirectives(await client.case.served())).toEqual(
      expect.arrayContaining(['use client', 'use strict']),
    )
  })

  test.each([
    {
      name: 'a member assignment',
      code: `function Tabs() { return <div /> }
Tabs.Panel = function Panel() { return <Hydrate when={load()}><Heavy /></Hydrate> }
export { Tabs }`,
      render: 'h(m.Tabs.Panel)',
    },
    {
      name: 'a call argument',
      code: `import { register, registry } from './register'
register('panel', () => <Hydrate when={load()}><Heavy /></Hydrate>)
export { registry }`,
      render: "h(m.registry.get('panel'))",
    },
    {
      name: 'a member assignment next to a default export',
      code: `import { memo } from 'react'
function Tabs() { return <div /> }
Tabs.Panel = function Panel() { return <Hydrate when={load()}><Heavy /></Hydrate> }
export default memo(() => <Hydrate when={load()}><Heavy /></Hydrate>)
export { Tabs }`,
      render: "h('div', null, h(m.Tabs.Panel), h(m.default))",
    },
  ])(
    'client: a boundary inside $name splits its children',
    async ({ code, render }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}import { Chart } from './chart'
const tone = 'x'
function Heavy() { return <Chart t={tone} /> }
${code}`,
        {
          render,
          files: {
            './chart':
              'export const Chart = (p: { t: string }) => <i>{p.t}</i>',
            './register.ts': `export const registry = new Map<string, () => unknown>()
export const register = (key: string, component: () => unknown) => { registry.set(key, component) }`,
          },
        },
      )
      expect(client.html).toContain('<i>x</i>')
      expect(client.lazy).toContain('./chart')
    },
  )

  // SPEC J5.6
  const erasedFiles = {
    './heavy': 'export const Heavy = () => <b>heavy</b>',
    './db.server.ts': `export const db = { ok: (v: string) => v }`,
    './chart': 'export const Chart = (p: { c?: unknown }) => <i>chart</i>',
  }
  test.each([
    {
      name: 'a server-only fn',
      code: `import { createServerOnlyFn } from '@tanstack/react-start'
import { Heavy } from './heavy'
export const panel = createServerOnlyFn(() => <Hydrate when={load()}><Heavy /></Hydrate>)
export const Page = () => <div><Hydrate when={load()}><p>b</p></Hydrate></div>`,
    },
    {
      name: 'a component only a server-only fn renders',
      code: `import { createServerOnlyFn } from '@tanstack/react-start'
import { Heavy } from './heavy'
function ServerPanel() { return <Hydrate when={load()}><Heavy /></Hydrate> }
export const panel = createServerOnlyFn(() => <ServerPanel />)
export const Page = () => <div><Hydrate when={load()}><p>b</p></Hydrate></div>`,
    },
    {
      name: 'a function only a handler calls, assigning state an export reads',
      code: `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
import { Chart } from './chart'
let cache: Map<string, number> | null = null
function clear() { cache = null; return db.ok('SECRET') }
export const reset = createServerFn().handler(async () => clear())
export function getCache() { return (cache ??= new Map()) }
export function Page() { return <Hydrate when={load()}><Chart /></Hydrate> }`,
    },
    {
      name: 'a function only a handler calls, assigning state the children read',
      code: `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
import { Chart } from './chart'
let cache: Map<string, number> | null = null
function clear() { cache = null; return db.ok('SECRET') }
export const reset = createServerFn().handler(async () => clear())
function getCache() { return (cache ??= new Map()) }
export function Page() { return <Hydrate when={load()}><Chart c={getCache()} /></Hydrate> }`,
    },
  ])(
    'client: a boundary inside $name loads nothing of the erased code',
    async ({ code }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}${code}`,
        { files: erasedFiles },
      )
      for (const erased of ['./heavy', './db.server']) {
        expect(client.loaded).not.toContain(erased)
        expect(client.lazy).not.toContain(erased)
      }
    },
  )

  test('client: a boundary after one inside <ClientOnly> children hydrates cleanly', async () => {
    const client = await renderClient(
      hosts,
      `${head}import { ClientOnly } from '@tanstack/react-router'
export const Page = () => <div><ClientOnly fallback={<i />}><Hydrate when={load()}><p>a</p></Hydrate></ClientOnly><Hydrate when={load()}><p>b</p></Hydrate></div>`,
    )
    expectHydratedCleanly(client)
    expect(client.html).toContain('<p>b</p>')
  })

  test('client: a boundary with unsafe children inside a server-only fn compiles; the server refuses it', async () => {
    const code = `${head}import { createServerOnlyFn } from '@tanstack/react-start'
import { useThing } from './hooks'
export const panel = createServerOnlyFn(() => <Hydrate when={load()}><p>{useThing()}</p></Hydrate>)
export const Page = () => <div><Hydrate when={load()}><p>b</p></Hydrate></div>`
    const startCase = await hosts.start.case({
      'module.tsx': code,
      'hooks.ts': `export const useThing = () => 'thing'`,
    })
    expect(await compileError(startCase, 'client')).toBeUndefined()
    expectCompileError(await compileError(startCase, 'ssr'), {
      source: code,
      at: 'useThing()',
      column: true,
    })
  })

  test('client: the split shorthand splits the children', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}export function Page() {
  return <Hydrate when={load()} split><p>child</p></Hydrate>
}`,
    )
    expect(client.html).toContain('<p>child</p>')
  })

  test.each([
    {
      // A shared object may keep its fallback on the server (SPEC J5.3).
      name: 'boundaries spreading an object shared by two boundaries render their children',
      code: `const opts = { fallback: <p>server-fallback</p> }
export function Page() { return <><Hydrate when={load()} {...opts}><p>a</p></Hydrate><Hydrate when={load()} {...opts}><p>b</p></Hydrate></> }`,
      children: ['<p>a</p>', '<p>b</p>'],
    },
    {
      name: 'boundaries spreading an object returned by a call render their children',
      code: `const makeOpts = () => ({ fallback: <p>server-fallback</p> })
const opts = makeOpts()
export function Page() { return <Hydrate when={load()} {...opts}><p>child</p></Hydrate> }`,
      children: ['<p>child</p>'],
    },
    {
      name: 'params used only by the fallback keep later params in place',
      code: `export function List({ items }) {
  return <ul>{items.map((item, i) => <Hydrate when={load()} key={i} fallback={<p>{item}</p>}><li>{i}</li></Hydrate>)}</ul>
}
export function Card(label, body) {
  return <Hydrate when={load()} fallback={<p>{label}</p>}><p>{body}</p></Hydrate>
}`,
      options: {
        render: `h('main', null, h(m.List, { items: ['a', 'b'] }), m.Card('L', 'B'))`,
      },
      children: ['<li>0</li>', '<li>1</li>', '<p>B</p>'],
    },
    {
      name: 'a destructuring shared by the fallback and the children keeps the children binding',
      code: `export function Page(props) {
  const { a, b } = props
  return <Hydrate when={load()} fallback={<p>{a}</p>}><p>{b}</p></Hydrate>
}`,
      options: { props: { a: 'A', b: 'B' } },
      children: ['<p>B</p>'],
    },
  ])('server: $name', async ({ code, options, children }) => {
    const server = await renderServer(hosts, `${head}${code}`, options)
    const source = await renderSource(hosts, `${head}${code}`, options)
    expect(withoutHydrationIds(server.html)).toBe(source.html)
    for (const child of children) {
      expect(server.html).toContain(child)
    }
  })

  test('server: a split={false} boundary loses a fallback passed through a spread too', async () => {
    const code = `${head}export function Page() {
  return <Hydrate when={load()} split={false} {...{ fallback: <p>server-fallback</p> }}><p>child</p></Hydrate>
}`
    const server = await renderServer(hosts, code)
    expect(server.code).not.toContain('server-fallback')
    expect(withoutHydrationIds(server.html)).toBe(
      (await renderSource(hosts, code)).html,
    )
    expect(server.html).toContain('<p>child</p>')
  })

  test('server: a loop variable used only by the fallback keeps the module valid', async () => {
    const code = `${head}export function List({ xs }) {
  const out = []
  for (const x of xs) out.push(<Hydrate when={load()} fallback={<p>{x}</p>}><p>child</p></Hydrate>)
  return out
}`
    const server = await renderServer(hosts, code, {
      render: `h(m.List, { xs: ['a', 'b'] })`,
    })
    expect(server.html.match(/<p>child<\/p>/g)).toHaveLength(2)
  })

  test.each([
    { name: 'Page', props: { flag: true, items: ['x'] } },
    { name: 'Page', props: { flag: false, items: ['x'] } },
    { name: 'Other', props: { early: true } },
    { name: 'Other', props: { early: false } },
  ])(
    'client: boundaries in conditionals and callbacks hydrate like the server renders them: $name $props',
    async ({ name, props }) => {
      const code = `${head}import { idle } from '@tanstack/react-start/hydration'
export function Page({ flag, items }) {
  return <div>
    {flag ? <Hydrate when={idle()}><p>yes</p></Hydrate> : <Hydrate when={idle()}><p>no</p></Hydrate>}
    {flag && <Hydrate when={idle()}><p>and</p></Hydrate>}
    {items.map(function (item, idx) { return <Hydrate when={idle()} key={idx}><p>{'fn' + item}</p></Hydrate> })}
    {items.map((item) => <Hydrate when={idle()} key={item}><p>{'arrow' + item}</p></Hydrate>)}
  </div>
}
export function Other({ early }) {
  if (early) { return <Hydrate when={idle()}><p>early</p></Hydrate> }
  return <Hydrate when={idle()}><p>late</p></Hydrate>
}`
      const { server } = await expectRendersLikeSource(hosts, code, {
        render: `h(m.${name}, props)`,
        props,
      })
      expect(server.html).toContain('data-ts-hydrate-id')
    },
  )

  test('client: a module compiled under an id with another query keeps the server boundary ids', async () => {
    const started = await startEditHost()
    const file = 'hydrate-split-route.tsx'
    await started.start.edit({
      [`src/routes/${file}`]: `import { createFileRoute } from '@tanstack/react-router'
${head}import { idle } from '@tanstack/react-start/hydration'
export const Route = createFileRoute('/hydrate-split-route')({
  component: Page,
})
function Page() {
  return <div><Hydrate when={idle()}><p>one</p></Hydrate><Hydrate when={idle()}><p>two</p></Hydrate></div>
}`,
    })
    const client = await renderClient(started, '', {
      target: {
        dir: 'src/routes',
        setup: false,
        ssr: (name: string) =>
          started.start.host.importServer(`/src/routes/${name}`),
        served: (name: string, environment: 'client' | 'ssr') =>
          started.start.host.transform(`/src/routes/${name}`, environment),
      },
      file,
      render: 'h(m.Route.options.component)',
      // As the router does before rendering a split route component.
      beforeRender: 'await m.Route.options.component.preload?.()',
      freshPage: true,
    })
    expectHydratedCleanly(client)
    expect(client.html).toBe(client.server.html)
    expectRenderedThroughChunks(client)
    expect(client.html).toContain('<p>one</p>')
    expect(client.html).toContain('<p>two</p>')
  })

  test('client: a split={false} boundary nested in another does not shift the ids of later boundaries', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { idle } from '@tanstack/react-start/hydration'
export function Page() {
  return <div><Hydrate when={idle()}><section><Hydrate when={idle()} split={false}><b>inline</b></Hydrate></section></Hydrate><Hydrate when={idle()}><p>second</p></Hydrate></div>
}`,
    )
    expect(client.html).toContain('<b>inline</b>')
    expect(client.html).toContain('<p>second</p>')
  })

  test('client: a call whose name only contains "use" is split', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { houseNumber } from './format'
export function Page() {
  return <Hydrate when={load()}><p>{houseNumber()}</p></Hydrate>
}`,
      { files: { './format.ts': `export const houseNumber = () => '12'` } },
    )
    expect(client.html).toContain('<p>12</p>')
  })

  test.each([
    {
      name: 'an exported server fn also called by the parent',
      code: `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { db } from '${serverOnlyModule}'
export const greet = createServerFn().handler(async () => db.read('greet-handler-marker'))
export function Page() {
  return <><button onClick={() => greet()}>a</button><Hydrate when={load()}><button onClick={() => greet()}>b</button></Hydrate></>
}`,
    },
    {
      name: 'a private server fn only called by the children',
      code: `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { db } from '${serverOnlyModule}'
const greet = createServerFn().handler(async () => db.read('greet-handler-marker'))
export function Page() {
  return <Hydrate when={load()}><button onClick={() => greet()}>b</button></Hydrate>
}`,
    },
  ])(
    'client: $name keeps its handler out of the parent and the split chunk',
    async ({ code }) => {
      const client = await renderClient(hosts, code, {
        files: { 'db.server.ts': `export const db = { read: (x) => x }` },
      })
      expectHydratedCleanly(client)
      expectRenderedThroughChunks(client)
      const shipped = {
        parent: await client.case.served(),
        ...(await lazyCode(hosts, client)),
      }
      for (const [url, output] of Object.entries(shipped)) {
        expect(output, url).not.toContain('greet-handler-marker')
      }
      expectNotLoaded(await client.case.loads(), [serverOnlyModule])
      expect(client.lazy).not.toContain(serverOnlyModule)
    },
  )
})

describe('the split chunk', () => {
  test.each([
    {
      name: 'entities',
      text: '&amp; &#38; &#x26;',
      rendered: '&amp; &amp; &amp;',
    },
    {
      name: 'numeric entities',
      text: '&copy; &#169; &#xA9;',
      rendered: '© © ©',
    },
  ])(
    'client: a text-only child renders like JSX text: $name',
    async ({ text, rendered }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}export function Page() {
  return <Hydrate when={load()}>${text}</Hydrate>
}`,
        { split: false },
      )
      expect(client.html).toContain(rendered)
    },
  )

  test.each([
    {
      name: 'a text child',
      boundary: '<Hydrate when={load()}>plain</Hydrate>',
    },
    {
      name: 'a string child',
      boundary: "<Hydrate when={load()}>{'plain'}</Hydrate>",
    },
    {
      name: 'a template child',
      boundary: '<Hydrate when={load()}>{`plain`}</Hydrate>',
    },
    {
      name: 'a string children prop',
      boundary: '<Hydrate when={load()} children="plain" />',
    },
    {
      name: 'a string expression children prop',
      boundary: "<Hydrate when={load()} children={'plain'} />",
    },
  ])('client: $name is not split', async ({ boundary }) => {
    const code = `${head}export function Page() {
  return <main>${boundary}</main>
}`
    const startCase = await hosts.start.case({ 'module.tsx': code })
    expect(await startCase.served()).not.toContain('tss-hydrate')
  })

  test.each([
    {
      name: 'a captured prop',
      code: `export function Page({ label }) {
  return <Hydrate when={load()}>{label}</Hydrate>
}`,
      props: { label: 'label-marker' },
    },
    {
      name: 'the children of a wrapper',
      code: `export function Page(props) {
  return <Hydrate when={load()}>{props.children}</Hydrate>
}`,
      props: { children: 'label-marker' },
    },
  ])(
    'client: a single expression child ($name) renders through the chunk',
    async ({ code, props }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}${code}`,
        { props },
      )
      expect(client.html).toContain('label-marker')
    },
  )

  test('client: the chunk does not import what only a server fn handler uses', async () => {
    const client = await renderClient(
      hosts,
      `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { db } from './db'
export const getUser = createServerFn().handler(async () => db.read())
export function Page() {
  return <Hydrate when={load()}><p>child</p></Hydrate>
}`,
      { files: { './db.ts': `export const db = { read: () => 'db' }` } },
    )
    expectHydratedCleanly(client)
    expectRenderedThroughChunks(client)
    expectNotLoaded(await client.case.loads(), ['./db'])
    expect(client.lazy).not.toContain('./db')
  })

  test('client: boundaries with null children render like the source', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { idle } from '@tanstack/react-start/hydration'
export function Page() {
  return <div><Hydrate when={idle()} children={null} /><Hydrate when={idle()}>{null}</Hydrate></div>
}`,
      { split: false },
    )
    expect(client.server.html.match(/data-ts-hydrate-id=/g)).toHaveLength(2)
  })

  // Invalid TypeScript (`children` is required), reachable from JavaScript.
  test('client: empty, self-closing and comment-only boundaries render nothing and keep their props, or are rejected at their line', async () => {
    const code = `${head}import { idle } from '@tanstack/react-start/hydration'
export function Page() {
  return <div><Hydrate when={idle()}></Hydrate><Hydrate when={idle()} /><Hydrate when={idle()}>{/* nothing */}</Hydrate></div>
}`
    const startCase = await hosts.start.case({ 'module.tsx': code })
    let rejected = false
    for (const environment of ['client', 'ssr'] as const) {
      const error = await compileError(startCase, environment)
      if (error !== undefined) {
        expectCompileError(error, { source: code, at: '<Hydrate' })
        rejected = true
      }
    }
    if (rejected) {
      return
    }
    const { client } = await expectRendersLikeSource(hosts, code, {
      split: false,
    })
    expect(client.server.html.match(/data-ts-hydrate-id=/g)).toHaveLength(3)
  })

  test.each([
    { name: 'last', attributes: 'when={idle()} children={<Chart />}' },
    { name: 'first', attributes: 'children={<Chart />} when={idle()}' },
  ])(
    'client: the children prop ($name) of a self-closing boundary is deferred',
    async ({ attributes }) => {
      const client = await renderClient(
        hosts,
        `${head}import { idle } from '@tanstack/react-start/hydration'
import { Chart } from './chart'
export function Page() {
  return <Hydrate ${attributes} />
}`,
        { files: { './chart': `export const Chart = () => 'chart'` } },
      )
      expect(client.loaded).not.toContain('./chart')
      expect(client.lazy).toContain('./chart')
      expect(client.html).toContain('chart')
    },
  )

  test('client: the children prop of a self-closing boundary renders like on the server', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { idle } from '@tanstack/react-start/hydration'
import { Chart } from './chart'
export function Page() {
  return <section><Hydrate when={idle()} children={<Chart />} /></section>
}`,
      {
        files: { './chart': `export const Chart = () => 'chart'` },
        split: false,
      },
    )
    expect(client.html).toContain('chart')
    expect(client.server.html).toContain('data-ts-hydrate-id')
  })

  test('client: a chunk id renders the same children when the same source is compiled again', async () => {
    const source = `${head}export function Page() {
  return <Hydrate when={load()}><p>chunk-marker</p></Hydrate>
}`
    const started = await startEditHost()
    const files = await editableFiles(started, source)
    const render = async () => {
      const rendered = await renderClient(started, '', {
        target: files.target,
        freshPage: true,
      })
      expectHydratedCleanly(rendered)
      expectRenderedThroughChunks(rendered)
      return rendered.html
    }
    const first = await render()
    expect(first).toContain('<p>chunk-marker</p>')
    await files.edit(`${source}\n`)
    expect(await render()).toBe(first)
  })

  test('client: the source maps of the chunk and the parent point at the original code', async () => {
    const source = `${head}import { visible } from '@tanstack/react-start/hydration'
export function Page() {
  const fail = () => {
    throw new Error('parent-throw')
  }
  return (
    <main onClick={fail}>
      <Hydrate when={visible()}>
        <button onClick={() => { throw new Error('child-throw') }}>x</button>
      </Hydrate>
    </main>
  )
}`
    const client = await renderClient(hosts, source)
    expectRenderedThroughChunks(client)
    const parent = await servedWithMap(hosts, client.case.url())
    const chunks = await Promise.all(
      client.chunks.map((url) => servedWithMap(hosts, url)),
    )
    const expectMarkersMapped = (
      output: { code: string; map?: unknown },
      marker: string,
    ) => {
      const offsets = tokenOffsets(output.code, { string: marker })
      const original = positionAt(source, source.indexOf(`'${marker}'`))
      for (const offset of offsets) {
        expectMapsTo(
          output.map as SourceMapInput,
          positionAt(output.code, offset),
          {
            file: client.case.file(),
            line: original.line,
            column: original.column,
          },
        )
      }
      return offsets.length
    }
    // Each handler stays in its side; any other copy maps back too.
    expect(expectMarkersMapped(parent, 'parent-throw')).toBeGreaterThan(0)
    expectMarkersMapped(parent, 'child-throw')
    let inChunks = 0
    for (const chunk of chunks) {
      inChunks += expectMarkersMapped(chunk, 'child-throw')
      expectMarkersMapped(chunk, 'parent-throw')
    }
    expect(inChunks).toBeGreaterThan(0)
  })

  test('client: the chunks of a module stay loadable after another module is compiled', async () => {
    const sources = {
      A: `${head}export function A() { return <Hydrate when={load()}><p>first</p></Hydrate> }`,
      B: `${head}export function B() { return <Hydrate when={load()}><p>second</p></Hydrate> }`,
    }
    const startCase = await hosts.start.case({
      'setup.ts': 'export {}\n',
      'first.tsx': sources.A,
      'second.tsx': sources.B,
    })
    // Both are compiled before either renders.
    await startCase.served('first.tsx')
    await startCase.served('second.tsx')
    for (const [name, file, child] of [
      ['A', 'first.tsx', '<p>first</p>'],
      ['B', 'second.tsx', '<p>second</p>'],
    ] as const) {
      const rendered = await renderClient(hosts, '', {
        target: startCase,
        file,
        render: `h(m.${name})`,
      })
      expectHydratedCleanly(rendered)
      expectRenderedThroughChunks(rendered)
      expect(rendered.html).toContain(child)
    }
  })

  // SPEC J5.2: `never()` keeps the nested gate shut.
  test('client: the children of a nested boundary wait for its own gate', async () => {
    const client = await renderClient(
      hosts,
      `${head}import { never } from '@tanstack/react-start/hydration'
import { Chart } from './chart'
import { Inner } from './inner'
export function Page() {
  return <Hydrate when={load()}><section><Chart /><Hydrate when={never()}><Inner /></Hydrate></section></Hydrate>
}`,
      {
        files: {
          './chart': `export const Chart = () => <figure>chart</figure>`,
          './inner': `export const Inner = () => <p>inner</p>`,
        },
      },
    )
    expectHydratedCleanly(client)
    expect(client.html).toContain('<figure>chart</figure>')
    expect(client.html).toContain('<p>inner</p>')
    expect(client.loaded).not.toContain('./chart')
    expect(client.lazy).toContain('./chart')
    expect(client.loaded).not.toContain('./inner')
    expect(client.lazy).not.toContain('./inner')
  })

  // SPEC J5.2
  test('client: opening one of two sibling boundaries loads its children only', async () => {
    const client = await renderClient(
      hosts,
      `${head}import { interaction } from '@tanstack/react-start/hydration'
import { Chart } from './chart'
import { Table } from './table'
export function Page() {
  return <><Hydrate when={interaction()}><Chart /></Hydrate><Hydrate when={interaction()}><Table /></Hydrate></>
}`,
      {
        files: {
          './chart': `export const Chart = () => <figure>chart</figure>`,
          './table': `export const Table = () => <table><tbody><tr><td>table</td></tr></tbody></table>`,
        },
        gates: `(boundary) => boundary.textContent.includes('chart')`,
      },
    )
    expectHydratedCleanly(client)
    expect(client.html).toContain('<figure>chart</figure>')
    expect(client.html).toContain('<td>table</td>')
    expect(client.loaded).not.toContain('./chart')
    expect(client.loaded).not.toContain('./table')
    expect(client.lazy).toContain('./chart')
    expect(client.lazy).not.toContain('./table')
    expectRenderedThroughChunks(client)
  })

  test('client: react split code of a boundary and a nested one renders with its own packages', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
export function Page() {
  return <Hydrate when={load()}><section><Hydrate when={load()}><p>react</p></Hydrate></section></Hydrate>
}`,
    )
    expect(client.html).toContain('<p>react</p>')
    expect(client.lazy.filter((url) => /solid/.test(url))).toEqual([])
    expect(
      (await client.case.loads()).filter((name) => /solid/.test(name)),
    ).toEqual([])
  })

  test('client: solid split code of a boundary and a nested one is valid and uses the Solid packages only', async () => {
    const mounted =
      await solidHost.mount(`import { Hydrate } from '@tanstack/solid-start'
import { load } from '@tanstack/solid-start/hydration'
export function Page() {
  return <Hydrate when={load()}><section><Hydrate when={load()}><p>solid</p></Hydrate></section></Hydrate>
}`)
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('<p>solid</p>')
    expect(mounted.lazy).not.toEqual([])
    const isReact = (name: string) =>
      /^(?:\/node_modules\/\.vite\/deps\/)?(react|react-dom)(?:[_/.]|$)|@tanstack\/react-/.test(
        name,
      )
    expect(mounted.lazy.filter(isReact)).toEqual([])
    expect(mounted.loads.filter(isReact)).toEqual([])
    expect(mounted.serverLoads.filter(isReact)).toEqual([])
  })

  test.each([
    {
      name: 'children may contain return statements',
      code: `const letters = ['a', 'b']
export function Page() {
  return <Hydrate when={load()}><ul onClick={() => { return 'click' }}>{letters.map((letter) => { const upper = letter.toUpperCase(); return <li>{upper}</li> })}{(function () { return 'iife' })()}</ul></Hydrate>
}`,
      html: ['<ul><li>A</li><li>B</li>iife</ul>'],
    },
    {
      name: 'default, namespace and aliased imports and namespaced names in the children',
      code: `import Chart from './chart'
import * as UI from './ui'
import { format as fmt, default as theme } from './format'
export function Page() {
  return <Hydrate when={load()}><Chart /><UI.Button label={fmt(theme)} /><svg><use xlink:href="#icon" /></svg></Hydrate>
}`,
      options: {
        files: {
          './chart': `export default () => <figure>chart</figure>`,
          './ui': `export const Button = ({ label }) => <button>{label}</button>`,
          './format.ts': `export const format = (value: string) => \`[\${value}]\`
export default 'dark'`,
        },
      },
      html: ['<figure>chart</figure><button>[dark]</button>', '#icon'],
    },
    {
      // The markup comparison checks every attribute.
      name: 'string attributes keep their value',
      code: `export function Page() {
  return <Hydrate when={load()}><span title="Fish &amp; Chips &copy;" data-q='say "hi"' data-n="a
b" dangerouslySetInnerHTML={{ __html: "<h1>I'm an h1!</h1>" }} /></Hydrate>
}`,
      html: ["<h1>I'm an h1!</h1>"],
    },
    {
      name: 'an anonymous default-exported component splits its boundary',
      code: `const label = 'default'
export default () => <Hydrate when={load()}><p>{label}</p></Hydrate>`,
      options: { render: 'h(m.default)' },
      html: ['<p>default</p>'],
    },
    {
      name: 'the children read a module-level destructuring of an import',
      code: `import { source } from './lib'
const fallback = 'd'
const [a, { b = fallback, ...rest }] = source
export function Page() {
  return <Hydrate when={load()}><p>{[a, b, JSON.stringify(rest)].join('|')}</p></Hydrate>
}`,
      options: {
        files: {
          './lib.ts': `export const source = ['A', { extra: 'x' }]`,
        } as Record<string, string>,
      },
      html: ['<p>A|d|{"extra":"x"}</p>'],
    },
    {
      name: 'a module-level let only the children use stays mutable',
      code: `let renders = 0
export function Page() {
  return <Hydrate when={load()}><p>{++renders}</p></Hydrate>
}`,
      options: {
        render: `[h(m.Page, { key: 'first' }), h(m.Page, { key: 'second' })]`,
      },
      html: ['<p>1</p>', '<p>2</p>'],
    },
    {
      // The chunk holds its own copy (KNOWN-BUGS.md accepted limits): output only.
      name: 'exported declarations of every form used by the children render',
      code: `export const [a, { b }] = ['a', { b: 'b' }]
const exp1 = 'e1'
const internal = 'i'
export { exp1, internal as expr2 }
export function foo() { return 'foo' }
export class Bar { static id = 'bar' }
export function Page() {
  return <Hydrate when={load()}><p>{[a, b, exp1, internal, foo(), Bar.id].join('|')}</p></Hydrate>
}`,
      html: ['<p>a|b|e1|i|foo|bar</p>'],
    },
    {
      name: 'an overloaded function used by the children keeps its implementation',
      code: `function label(value: string): string
function label(value: number): string
function label(value: unknown) { return 'label:' + String(value) }
export function Page() {
  return <Hydrate when={load()}><p>{label(1)}</p></Hydrate>
}`,
      html: ['<p>label:1</p>'],
    },
  ])('client: $name', async ({ code, options, html }) => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}${code}`,
      options,
    )
    for (const part of html) {
      expect(client.html).toContain(part)
    }
  })

  test.each([
    { name: 'object', declaration: `const { a, b } = { a: 'A', b: 'B' }` },
    { name: 'array', declaration: `const [a, b] = ['A', 'B']` },
    { name: 'rest', declaration: `const { a, ...b } = { a: 'A', c: 'B' }` },
  ])(
    'client: an $name destructuring shared by the parent and the children keeps both bindings',
    async ({ declaration }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}${declaration}
export const fromRoot = () => JSON.stringify(b)
export function Page() {
  return <Hydrate when={load()}><p>{a}</p></Hydrate>
}`,
        { script: 'return m.fromRoot()' },
      )
      expect(client.result).toContain('B')
      expect(client.html).toContain('<p>A</p>')
    },
  )

  test('client: helpers shared by two boundaries and an export stay available to each', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}const scrollState = (el) => ({ x: el.x, y: el.y })
const saveScroll = (s) => s.x + s.y
const bigHelper = (el) => saveScroll(scrollState(el))
export const direct = saveScroll(scrollState({ x: 1, y: 1 }))
export function App() {
  return <><Hydrate when={load()}><p>{bigHelper({ x: 1, y: 2 })}</p></Hydrate><Hydrate when={load()}><p>{scrollState({ x: 3, y: 4 }).y}</p></Hydrate></>
}`,
      { render: 'h(m.App)', script: 'return m.direct' },
    )
    expect(client.result).toBe(2)
    expect(client.html).toContain('<p>3</p>')
    expect(client.html).toContain('<p>4</p>')
  })

  describe('a route file', () => {
    test('client: an exported component of a route file renders in the chunk, and the route is created once', async () => {
      const code = `import { createFileRoute } from '@tanstack/react-router'
${head}import { visible } from '@tanstack/react-start/hydration'
import { track } from './track'
export const Route = track(createFileRoute('/test')({
  component: Page,
}))
export const label = 'Ada'
export const Widget = () => {
  return <p>{label}</p>
}
function Page() {
  return <Hydrate when={visible()}><Widget /></Hydrate>
}`
      const { client } = await expectRendersLikeSource(hosts, code, {
        files: {
          './track': `export function track(route) {
  globalThis.__routes = (globalThis.__routes ?? 0) + 1
  return route
}`,
        },
        setup: `globalThis.__routes = 0
export const cleanup = ['__routes']`,
        render: 'h(m.Route.options.component)',
        script: 'return globalThis.__routes',
      })
      expect(client.html).toContain('<p>Ada</p>')
      expect(client.result).toBe(1)
    })
  })

  /** A page whose split child renders `Widget`, declared by `body`. */
  const widgetPage = (body: string) => `${head}${body}
export function Page(props) {
  return <Hydrate when={load()}><Widget {...props} /></Hydrate>
}`

  test.each([
    {
      name: 'a catch parameter shadowing a module binding',
      body: `const error = 'module'
function Widget() {
  let caught
  try {
    throw 'thrown'
  } catch (error) {
    caught = error
  }
  return <p>{caught}-{error}</p>
}`,
      expected: '<p>thrown-module</p>',
    },
    {
      name: 'a named function expression shadowing a module binding',
      body: `const helper = () => 'module'
function Widget() {
  const local = function helper(n) {
    return n > 0 ? helper(n - 1) : 'local'
  }
  return <p>{local(2)}/{helper()}</p>
}`,
      expected: '<p>local/module</p>',
    },
    {
      name: 'parameter defaults reading module bindings',
      body: `const fallback = 'fb'
function Widget({ title = fallback, items: [first = fallback.toUpperCase()] = [] }) {
  return <p>{title}{first}</p>
}`,
      expected: '<p>fbFB</p>',
    },
    {
      name: 'a hoisted local function reading a module binding declared later',
      body: `function Widget() {
  const x = format()
  function format() {
    return prefix + 'x'
  }
  return <p>{x}</p>
}
const prefix = 'p-'`,
      expected: '<p>p-x</p>',
    },
    {
      name: 'a local class with a static block and a private field',
      body: `const base = 2
function Widget() {
  class Counter {
    static start
    static {
      Counter.start = base * 2
    }
    #n = Counter.start
    get n() {
      return this.#n
    }
  }
  return <p>{new Counter().n}</p>
}`,
      expected: '<p>4</p>',
    },
  ])(
    'client: the chunk renders like the original with $name',
    async ({ body, expected }) => {
      const { client } = await expectRendersLikeSource(hosts, widgetPage(body))
      expect(client.html).toContain(expected)
    },
  )

  describe('side effects of the component bodies it moves', () => {
    test.each([
      { name: 'a call', initializer: `useTracked('call')` },
      { name: 'an optional call', initializer: `useTracked?.('optional')` },
      {
        name: 'a member read of a call',
        initializer: `useTracked('member').length`,
      },
    ])(
      'client: an unused local initialized by $name still runs',
      async ({ initializer }) => {
        const code = widgetPage(`function useTracked(label) {
  globalThis.__hydrateCalls.push(label)
  return label
}
function Widget() {
  const unused = ${initializer}
  return <p>widget</p>
}`)
        const { client } = await expectRendersLikeSource(hosts, code, {
          setup: `globalThis.__hydrateCalls = []
export const cleanup = ['__hydrateCalls']`,
          script: 'return globalThis.__hydrateCalls.length',
        })
        expect(client.html).toContain('<p>widget</p>')
        expect(client.result).toBe(1)
      },
    )
  })
})
