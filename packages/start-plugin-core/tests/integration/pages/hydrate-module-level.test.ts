// `<Hydrate>` splits of module-level code the children use: the chunk
// declares what they read, under names that do not collide.
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import {
  createHydrateHost,
  expectRendersLikeSource,
  renderServer,
  renderSource,
} from '../../render'
import { generatedNames } from '../../hydrate-helpers'
import type { HydrateHost } from '../../render'

let hosts: HydrateHost
const openHosts = closeAfterAll()
beforeAll(async () => {
  hosts = await openHosts(() => createHydrateHost())
})

const head = `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
`

describe('module-level code used by the children', () => {
  test.each([
    {
      name: 'helpers the children call',
      module: (name: string) =>
        `function ${name}() { return 'module:${name}' }`,
      local: () => '',
      read: (name: string) => `${name}()`,
      value: (name: string) => `module:${name}`,
    },
    {
      name: 'bindings the children shadow with locals',
      module: (name: string) => `const ${name} = 'module:${name}'`,
      local: (name: string) => `const ${name} = 'local:${name}'`,
      read: (name: string) => name,
      value: (name: string) => `local:${name}`,
    },
  ])(
    'client: module-level $name, named like the generated bindings, do not collide',
    async ({ module: declare, local, read, value }) => {
      /** The page; the `probe` page's children also read a local. */
      const page = (
        names: Array<string>,
        probe = false,
      ) => `${head}import { idle } from '@tanstack/react-start/hydration'
${names.map(declare).join('\n')}
export function Page() {
  ${probe ? `const captured = 'c'\n  ` : ''}${names.map(local).join('\n  ')}
  return <><Hydrate when={load()} prefetch={idle()}><p>{[${[...(probe ? ['captured'] : []), ...names.map(read)].join(', ')}].join('|')}</p></Hydrate><Hydrate when={load()}><section><Hydrate when={load()}><b>nested</b></Hydrate></section></Hydrate></>
}`
      const names = await generatedNames(hosts, page([], true))
      const { client } = await expectRendersLikeSource(hosts, page(names))
      expect(client.html).toContain(`<p>${names.map(value).join('|')}</p>`)
      expect(client.html).toContain('<b>nested</b>')
    },
  )

  test.each([
    {
      name: 'directly',
      code: `export const Route = createFileRoute('/posts')({ component: Page })
export function Page() {
  return <Hydrate when={load()}><p>{Route.options.id}</p></Hydrate>
}`,
      rendered: '<p>/posts</p>',
    },
    {
      name: 'through a module helper',
      code: `export const Route = createFileRoute('/posts')({
  loader: () => 'data',
  component: Page,
})
function Comments() {
  return <p>{Route.options.loader() + ':' + Route.options.id}</p>
}
export function Page() {
  return <Hydrate when={load()}><Comments /></Hydrate>
}`,
      rendered: '<p>data:/posts</p>',
    },
    {
      name: 'exported under a specifier',
      code: `const Route = createFileRoute('/posts')({ component: Page })
export { Route }
export function Page() {
  return <Hydrate when={load()}><p>{Route.options.id}</p></Hydrate>
}`,
      rendered: '<p>/posts</p>',
    },
  ])(
    'client: split children reading Route $name use the one route',
    async ({ code, rendered }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}import { createFileRoute } from '@tanstack/react-router'
${code}`,
        {
          // As the route tree does.
          beforeRender: `m.Route.update({ id: '/posts' })`,
        },
      )
      expect(client.html).toContain(rendered)
    },
  )

  test('client: an unexported component named Route that the children render reaches the chunk', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}function Route() {
  return <p>local</p>
}
export function Page() {
  return <Hydrate when={load()}><Route /></Hydrate>
}`,
    )
    expect(client.html).toContain('<p>local</p>')
  })

  test('client: a var declared in a nested block that the children read reaches the chunk', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}try {
  var label = JSON.parse('"nested"')
} catch {}
export function Page() {
  return <Hydrate when={load()}><p>{label}</p></Hydrate>
}`,
    )
    expect(client.html).toContain('<p>nested</p>')
  })

  test('client: a nested boundary the children read at module level renders with an import written below it', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}const inner = <Hydrate when={load()}><p>A</p></Hydrate>
import { B } from './b'
export function Page() {
  return <Hydrate when={load()}><section>{inner}<B /></section></Hydrate>
}`,
      { files: { './b': `export const B = () => <p>B</p>` } },
    )
    expect(client.html).toContain('<p>A</p>')
    expect(client.html).toContain('<p>B</p>')
  })

  // (a leaf only erased code reads: removal's mark decides which boundaries live)
  const erasedLeaf = `import { createServerOnlyFn } from '@tanstack/react-start'
const { s = 'server', k } = (globalThis as any).claimCfg ?? { k: 'k' }
export const only = createServerOnlyFn(() => s)
`
  test.each([
    {
      name: 'a boundary in a helper the page and erased code call',
      code: `${head}${erasedLeaf}function Helper() { return <Hydrate when={load()}><p>helper {k}</p></Hydrate> }
export const fn = createServerOnlyFn(() => Helper())
export function Page() {
  return <Helper />
}`,
      html: '<p>helper k</p>',
    },
    {
      name: 'a boundary nested in a boundary',
      code: `${head}${erasedLeaf}export function Page() {
  return <Hydrate when={load()}><section><Hydrate when={load()}><p>inner {k}</p></Hydrate></section></Hydrate>
}`,
      html: '<p>inner k</p>',
    },
  ])('client: $name renders beside a removed leaf', async ({ code, html }) => {
    const { client } = await expectRendersLikeSource(hosts, code)
    expect(client.html).toContain(html)
  })

  test('client: a TypeScript import alias used by the split children is declared in the chunk', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { visible } from '@tanstack/react-start/hydration'
import * as ui from './ui'
import Card = ui.Card
function Panel() {
  return <Card title="hi" />
}
export function Page() {
  return <Hydrate when={visible()}><Panel /></Hydrate>
}`,
      {
        files: {
          './ui': `export const Card = (props: { title: string }) => <b>{props.title}</b>`,
        },
      },
    )
    expect(client.html).toContain('<b>hi</b>')
  })

  test.each([
    {
      name: 'a default-exported function',
      code: `export default function DefaultFn() { return 'default' }
export function Page() {
  return <Hydrate when={load()}><p>{DefaultFn()}</p></Hydrate>
}`,
      rendered: '<p>default</p>',
    },
    {
      name: 'TypeScript enums and namespaces',
      code: `export enum Tone { Loud = 'LOUD' }
namespace Labels { export const quiet = 'quiet' }
export function Page() {
  return <Hydrate when={load()}><p>{Tone.Loud + ':' + Labels.quiet}</p></Hydrate>
}`,
      rendered: '<p>LOUD:quiet</p>',
    },
    {
      name: 'a let the children only assign',
      code: `let renders = 0
export function Page() {
  return <Hydrate when={load()}><p>{(() => { renders = 1 })()}</p></Hydrate>
}`,
      rendered: '<p></p>',
    },
  ])(
    'client: $name used by the children reaches the chunk',
    async ({ code, rendered }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}${code}`,
        {
          render: '[h(m.Page, { key: 1 }), h(m.Page, { key: 2 })]',
        },
      )
      expect(client.html).toContain(rendered)
    },
  )

  // A classic JSX pragma naming an app factory that marks its elements with
  // `data-h` (like Emotion's `jsx`); the children also call it directly.
  const pragmaModule = `/** @jsxRuntime classic */
/** @jsx h */
import { h } from './h'
${head}export function Page() {
  return <div><Hydrate when={load()}><p>{h('i', null)}</p></Hydrate></div>
}`
  const pragmaFiles = {
    './h': `import { createElement } from 'react'
export function h(type, props, ...children) {
  return createElement(type, { ...props, 'data-h': '' }, ...children)
}`,
  }

  test('server: a module with a classic JSX pragma renders through its factory', async () => {
    const source = await renderSource(hosts, pragmaModule, {
      files: pragmaFiles,
    })
    expect(source.html).toContain('<div data-h="">')
    expect(source.html).toContain('<p data-h=""><i data-h=""></i></p>')
    expect(
      (await renderServer(hosts, pragmaModule, { files: pragmaFiles })).html,
    ).toBe(source.html)
  })
})
