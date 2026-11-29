// The forms of a `<Hydrate>` boundary: the server strips the client-only
// `fallback` however it is passed, `split={false}` keeps the children in place,
// unsplittable children are rejected or kept with a warning, and only the
// `Hydrate` of a `@tanstack/*-start` package is a boundary.
import { beforeAll, describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { closeAfterAll } from '../../file-end'
import {
  compileError,
  expectCompileError,
  expectNotSplit,
} from '../../regression-helpers'
import {
  createHydrateHost,
  createSolidHost,
  editableFiles,
  expectClientRendersLikeServer,
  expectHydratedCleanly,
  expectRendersLikeSource,
  renderClient,
  renderServer,
  renderSource,
  startEditHost,
  withoutHydrationIds,
} from '../../render'
import type { HydrateHost, RenderOptions, SolidHost } from '../../render'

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

const head = `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
`

/** The server renders `code` like the uncompiled source (ids blanked). */
async function expectServerRendersLikeSource(
  code: string,
  options: RenderOptions = {},
) {
  const source = await renderSource(hosts, code, options)
  const server = await renderServer(hosts, code, options)
  expect(withoutHydrationIds(server.html)).toBe(source.html)
  return server
}

describe('the server strips the client-only fallback, and only it', () => {
  /** A page whose boundary has `attributes`, between `before` and `after`. */
  const page = (attributes: string, before = '', after = '') =>
    `${before}export function Page() {
  return <Hydrate ${attributes}><p>child</p></Hydrate>
}${after}`
  const propsDecl = `const props = { when: visible(), fallback: <p>fallback-marker</p> }`
  const forms = [
    {
      name: 'a direct fallback',
      code: page('when={visible()} fallback={<p>fallback-marker</p>}'),
    },
    {
      name: 'a direct fallback with split={false}',
      code: page(
        'when={visible()} split={false} fallback={<p>fallback-marker</p>}',
      ),
    },
    {
      name: 'a direct fallback next to prefetch and onHydrated',
      code: page(
        `when={visible()} prefetch={() => {}} fallback={<p>fallback-marker</p>} onHydrated={() => 'hydrated'}`,
      ),
    },
    {
      name: 'an inline spread',
      code: page('{...{ when: visible(), fallback: <p>fallback-marker</p> }}'),
    },
    {
      name: 'a parenthesized inline spread',
      code: page(
        '{...({ when: visible(), fallback: <p>fallback-marker</p> })}',
      ),
    },
    {
      name: 'a spread used once, declared before the component',
      code: page('{...props}', `${propsDecl}\n`),
    },
    {
      name: 'a spread used once, declared after the component',
      code: page('{...props}', '', `\n${propsDecl}`),
    },
    {
      name: 'a parenthesized spread used once',
      code: page(
        '{...(props)}',
        'const props = ({ when: visible(), fallback: <p>fallback-marker</p> })\n',
      ),
    },
    {
      // Prettier's default trailing comma, on the only property
      name: 'a spread used once, holding only the fallback, with a trailing comma',
      code: page(
        'when={visible()} {...props}',
        'const props = {\n  fallback: <p>fallback-marker</p>,\n}\n',
      ),
    },
    {
      name: 'a module-level element',
      moduleLevel: true,
      code: page(
        'when={visible()} fallback={fallback}',
        'const fallback = <p>fallback-marker</p>\n',
      ),
    },
    {
      name: 'a module-level element with split={false}',
      moduleLevel: true,
      code: page(
        'when={visible()} split={false} fallback={fallback}',
        'const fallback = <p>fallback-marker</p>\n',
      ),
    },
    {
      name: 'a computed fallback key',
      code: page(
        "{...{ when: visible(), ['fallback']: <p>fallback-marker</p> }}",
      ),
    },
    {
      name: 'an inline spread with quoted keys',
      code: page(
        "{...{ 'when': visible(), 'fallback': <p>fallback-marker</p> }}",
      ),
    },
    {
      name: 'a spread used once with split={false}',
      code: page('split={false} {...props}', `${propsDecl}\n`),
    },
  ]

  const formsHead = `${head}import { visible } from '@tanstack/react-start/hydration'
`

  // A module-level fallback may stay declared, as dead code (SPEC §5.9).
  test.each(forms)(
    'server: $name is removed',
    async ({ code, moduleLevel }) => {
      const server = await expectServerRendersLikeSource(`${formsHead}${code}`)
      expect(server.html).toContain('<p>child</p>')
      if (!moduleLevel) {
        expect(server.code).not.toContain('fallback-marker')
      }
    },
  )

  test.each(forms)(
    'client: a boundary with $name renders like the server',
    async ({ code }) => {
      const { client } = await expectClientRendersLikeServer(
        hosts,
        `${formsHead}${code}`,
        { split: !code.includes('split={false}') },
      )
      expect(client.html).toContain('<p>child</p>')
    },
  )

  test.each([
    {
      name: 'an imported component',
      code: `import { Spinner } from './client-spinner'
export function Page() { return <Hydrate when={load()} fallback={<Spinner />}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a const component rendering an import',
      code: `import { Spinner } from './client-spinner'
const Fallback = () => <Spinner />
export function Page() { return <Hydrate when={load()} fallback={<Fallback />}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a function component rendering an import',
      code: `import { Spinner } from './client-spinner'
function Fallback() { return <Spinner /> }
export function Page() { return <Hydrate when={load()} fallback={<Fallback />}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a class rendering an import',
      code: `import { Spinner } from './client-spinner'
class Fallback { render() { return <Spinner /> } }
export function Page() { return <Hydrate when={load()} fallback={new Fallback().render()}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a binding in an inline spread',
      code: `import { Spinner } from './client-spinner'
const spinner = <Spinner />
export function Page() { return <Hydrate when={load()} {...{ fallback: spinner }}><p>child</p></Hydrate> }`,
    },
    {
      name: 'an element in an inline spread',
      code: `import { Spinner } from './client-spinner'
export function Page() { return <Hydrate when={load()} {...{ fallback: <Spinner /> }}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a destructured namespace import',
      code: `import * as lib from './client-spinner'
const { Spinner } = lib
export function Page() { return <Hydrate when={load()} fallback={<Spinner />}><p>child</p></Hydrate> }`,
    },
    {
      name: 'a declarator next to one the children read',
      code: `import { Spinner } from './client-spinner'
const label = 'child', spinner = <Spinner />
export function Page() { return <Hydrate when={load()} fallback={spinner}><p>{label}</p></Hydrate> }`,
    },
    {
      name: 'a spread used once with split={false}',
      code: `import { Spinner } from './client-spinner'
const opts = { fallback: <Spinner /> }
export function Page() { return <Hydrate when={load()} split={false} {...opts}><p>child</p></Hydrate> }`,
    },
  ])(
    'server: a fallback through $name does not load its client-only module',
    async ({ code }) => {
      const server = await expectServerRendersLikeSource(`${head}${code}`, {
        files: {
          './client-spinner': `export const Spinner = () => <i>spinner</i>`,
        },
      })
      expect(server.html).toContain('<p>child</p>')
      expectNotLoaded(await server.case.serverLoads(), ['./client-spinner'])
    },
  )

  test('server: a module-level destructuring read by the fallback and the children keeps the children binding', async () => {
    const server = await expectServerRendersLikeSource(
      `${head}const { a, b } = { a: 'A', b: 'B' }
export function Page() {
  return <Hydrate when={load()} fallback={<p>{a}{b}</p>}><p>{b}</p></Hydrate>
}`,
    )
    expect(server.html).toContain('<p>B</p>')
  })

  test.each([
    { name: 'a strategy call', when: 'idle()' },
    {
      name: 'a strategy call with options',
      when: `interaction({ events: 'focusin' })`,
    },
    // A media query that never matches: nothing loads.
    { name: 'a prop', when: 'props.when', closed: true },
    {
      name: 'a local',
      setup: `const strategy = media('(min-width: 1px)')\n  `,
      when: 'strategy',
    },
    {
      name: 'a conditional',
      when: 'props.eager ? load() : visible()',
    },
    {
      name: 'a function',
      when: `() => idle()`,
    },
  ])(
    'when as $name reaches the boundary in both environments',
    async ({ setup = '', when, closed = false }) => {
      const code = `${head}import { idle, interaction, media, visible } from '@tanstack/react-start/hydration'
export function Page(props) {
  ${setup}return <Hydrate when={${when}} fallback={<p>fallback-marker</p>}><p>child</p></Hydrate>
}`
      const { server, client } = await expectRendersLikeSource(hosts, code, {
        setup: `import { media } from '@tanstack/react-start/hydration'
globalThis.__propsWhen = media('(max-width: 2px)')
export const cleanup = ['__propsWhen']`,
        render: 'h(m.Page, { when: globalThis.__propsWhen, eager: false })',
        split: !closed,
      })
      if (closed) {
        expect(client.lazy).toEqual([])
      }
      expect(client.html).toContain('<p>child</p>')
      expect(server.code).not.toContain('fallback-marker')
    },
  )
})

/** A page whose boundary has the `split` attribute (`''`: none) and `children`. */
const childrenPage = (
  children: string,
  split = '',
) => `${head}import { idle } from '@tanstack/react-start/hydration'
import { useThing, use3D } from './hooks'
export function Page({ flag }: { flag?: boolean }) {
  return <Hydrate when={idle()}${split}>${children}</Hydrate>
}`

/** A class component whose boundary reads `this` or `super`. */
const classPage = (
  read: 'this' | 'super',
  split = '',
) => `${head}import { idle } from '@tanstack/react-start/hydration'
class Base {
  get title() {
    return 'super'
  }
}
export class Page extends Base {
  title2 = 'this'
  render() {
    return (
      <Hydrate when={idle()}${split}>
        <p>{${read === 'this' ? 'this.title2' : 'super.title'}}</p>
      </Hydrate>
    )
  }
}`

/** A real hook whose value depends on the component that calls it. */
const hooks = {
  './hooks': `import { useId } from 'react'
export const useThing = () => useId()
export const use3D = () => useId()`,
}

/** The client rejects `code` at a line of the boundary (SPEC J5.5, wording free: §5.7). */
async function expectExtractionRejected(host: HydrateHost, code: string) {
  const startCase = await host.start.case({
    'module.tsx': code,
    'hooks.ts': hooks['./hooks'],
  })
  const failure = await compileError(startCase, 'client')
  expect(failure, 'a client compile error').toBeInstanceOf(Error)
  const withReports = failure as { error?: unknown; reported?: Array<unknown> }
  const reported = Array.isArray(withReports.reported)
    ? [withReports.error, ...withReports.reported]
    : [failure]
  const first = diagnosticPosition(code, '<Hydrate').line
  const last = diagnosticPosition(code, '</Hydrate>').line
  const lines = Array.from(
    { length: last - first + 1 },
    (_, index) => first + index,
  )
  expect(
    lines.filter(
      (line) =>
        findDiagnostics(reported, {
          severity: 'error',
          position: { line },
        }).length > 0,
    ),
    `a line of the boundary (${first}-${last})`,
  ).not.toEqual([])
}

/** The unsafe children of SPEC J5.5. */
const unsafeChildren = [
  { name: 'a function child (an arrow)', children: '{() => <p>child</p>}' },
  {
    name: 'a function child (a parenthesized arrow)',
    children: '{(() => <p>child</p>)}',
  },
  {
    name: 'a function child (a function expression)',
    children: '{function () { return <p>child</p> }}',
  },
  { name: 'a hook call', children: '<p>{useThing()}</p>' },
  { name: 'a hook call named use3D', children: '<p>{use3D()}</p>' },
  { name: 'a parenthesized hook call', children: '<p>{(useThing)()}</p>' },
  {
    name: 'a hook call in an immediately invoked arrow',
    children: '<p>{(() => useThing())()}</p>',
  },
  {
    name: 'a hook call in an immediately invoked function expression',
    children: '<p>{(function () { return useThing() })()}</p>',
  },
]

describe('children that cannot be split', () => {
  test.each(unsafeChildren)(
    'client: $name is rejected at the boundary',
    async ({ children }) => {
      await expectExtractionRejected(hosts, childrenPage(children))
    },
  )

  // Only a literal split={false} opts out.
  test.each(unsafeChildren)(
    'client: $name with a dynamic split={flag} is rejected at the boundary',
    async ({ children }) => {
      await expectExtractionRejected(
        hosts,
        childrenPage(children, ' split={flag}'),
      )
    },
  )

  test.each([
    ...unsafeChildren.map(({ name, children }) => ({
      name,
      code: childrenPage(children, ' split={false}'),
      render: undefined,
    })),
    {
      name: 'a function child with a parenthesized false',
      code: childrenPage('{() => <p>child</p>}', ' split={(false)}'),
      render: undefined,
    },
    {
      name: 'a read of this',
      code: classPage('this', ' split={false}'),
      render: 'new m.Page().render()',
    },
    {
      name: 'a read of super',
      code: classPage('super', ' split={false}'),
      render: 'new m.Page().render()',
    },
  ])(
    '$name with split={false} stays in place in both environments',
    async ({ code, render }) => {
      const { client } = await expectRendersLikeSource(hosts, code, {
        files: hooks,
        render,
        split: false,
      })
      expect(client.lazy).toEqual([])
    },
  )

  test('a hook call in the props of the boundary runs in the parent render, and the children still split', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { useThing } from './hooks'
export function Page() {
  return <Hydrate when={useThing()}><p>child</p></Hydrate>
}`,
      {
        files: {
          './hooks': `import { useId } from 'react'
import { idle } from '@tanstack/react-start/hydration'
export const useThing = () => (useId(), idle())`,
        },
      },
    )
    expect(client.html).toContain('<p>child</p>')
  })

  test.each([true, false])(
    'a dynamic split={flag} (%s) still splits the children',
    async (flag) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${head}export function Page({ flag }) {
  return <Hydrate when={load()} split={flag}><p>child</p></Hydrate>
}`,
        { props: { flag } },
      )
      expect(client.html).toContain('<p>child</p>')
    },
  )

  test('client: a hook called through a namespace is rejected at the boundary', async () => {
    await expectExtractionRejected(
      hosts,
      `import * as React from 'react'
${childrenPage('<p id={React.useId()}>x</p>')}`,
    )
  })

  // React's `use` is a hook, recognised by binding, whatever its argument.
  const theme = `import { createContext } from 'react'
export const Theme = createContext('outside')
`
  const useCall = (
    imports: string,
    call: string,
    props = '',
  ) => `${head}${imports}
import { Theme } from './theme'
export function Page(${props}) {
  return (
    <Theme.Provider value="inside">
      <Hydrate when={load()}>
        <b>{${call}}</b>
      </Hydrate>
    </Theme.Provider>
  )
}`
  test.each([
    {
      name: 'use(Context)',
      code: useCall(`import { use } from 'react'`, 'use(Theme)'),
      at: 'use(Theme)',
    },
    {
      name: 'use(promise)',
      code: useCall(
        `import { use } from 'react'`,
        'use(text)',
        '{ text }: { text: Promise<string> }',
      ),
      at: 'use(text)',
    },
    {
      name: 'a renamed use',
      code: useCall(`import { use as read } from 'react'`, 'read(Theme)'),
      at: 'read(Theme)',
    },
    {
      name: 'React.use on a namespace import',
      code: useCall(`import * as React from 'react'`, 'React.use(Theme)'),
      at: 'React.use(Theme)',
    },
    {
      name: 'React.use on the default import',
      code: useCall(`import React from 'react'`, 'React.use(Theme)'),
      at: 'React.use(Theme)',
    },
  ])(
    'client: $name in the children is rejected at the call',
    async ({ code, at }) => {
      const startCase = await hosts.start.case({
        'module.tsx': code,
        'theme.tsx': theme,
      })
      expectCompileError(await compileError(startCase, 'client'), {
        source: code,
        at,
        column: true,
      })
    },
  )

  test.each([
    {
      name: 'in a child component',
      code: `${head}import { use } from 'react'
import { Theme } from './theme'
function ThemeText() {
  return <b>{use(Theme)}</b>
}
export function Page() {
  return <Theme.Provider value="inside"><Hydrate when={load()}><ThemeText /></Hydrate></Theme.Provider>
}`,
      split: undefined,
      reads: '<b>inside</b>',
    },
    {
      name: 'with split={false}',
      code: useCall(`import { use } from 'react'`, 'use(Theme)').replace(
        '<Hydrate when={load()}>',
        '<Hydrate when={load()} split={false}>',
      ),
      split: false,
      reads: '<b>outside</b>',
    },
  ])(
    'use(Context) $name reads the same context on both sides',
    async ({ code, split, reads }) => {
      const { client } = await expectRendersLikeSource(hosts, code, {
        files: { './theme': theme },
        split,
      })
      expect(client.html).toContain(reads)
    },
  )

  test('a local function named use in the children is no hook', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      useCall(`const use = (value: unknown) => String(value)`, 'use(1)'),
      { files: { './theme': theme } },
    )
    expect(client.html).toContain('<b>1</b>')
  })

  test.each([
    { name: 'this', code: classPage('this'), at: 'this.title2' },
    { name: 'super', code: classPage('super'), at: 'super.title' },
    {
      name: 'new.target of the component',
      code: `${head}export function Page() {
  return <Hydrate when={load()}><p>{String(new.target)}</p></Hydrate>
}`,
      at: 'new.target)',
    },
  ])('client: children reading $name are rejected', async ({ code, at }) => {
    const startCase = await hosts.start.case({ 'module.tsx': code })
    expectCompileError(await compileError(startCase, 'client'), {
      source: code,
      at,
      column: true,
    })
  })

  // Writes the split code would apply to a copy: warned at `at` (default the boundary).
  const solidHead = `import { Hydrate } from '@tanstack/solid-start'
import { load } from '@tanstack/solid-start/hydration'
`
  const capturedLocal = (hydrate: string) => `${hydrate}export function Page() {
  let count = 0
  return <Hydrate when={load()}><button onClick={() => count++}>{count}</button></Hydrate>
}`
  const isomorphicClientWrite = (
    framework: 'react' | 'solid',
  ) => `import { Hydrate, createIsomorphicFn } from '@tanstack/${framework}-start'
import { load } from '@tanstack/${framework}-start/hydration'
export function Page() {
  let n = 0
  return <Hydrate when={load()}><p>{createIsomorphicFn().server(() => 1).client(() => ++n)()}</p></Hydrate>
}`
  test.each([
    {
      name: 'assigning a captured local (React)',
      framework: 'react',
      code: capturedLocal(head),
      at: 'count++',
    },
    {
      name: 'assigning a captured local (Solid)',
      framework: 'solid',
      code: capturedLocal(solidHead),
      at: 'count++',
    },
    {
      name: 'assigning a captured local in the client implementation of an isomorphic fn (React)',
      framework: 'react',
      code: isomorphicClientWrite('react'),
      at: 'n)()',
    },
    {
      name: 'assigning a captured local in the client implementation of an isomorphic fn (Solid)',
      framework: 'solid',
      code: isomorphicClientWrite('solid'),
      at: 'n)()',
    },
    {
      name: 'assigning a var a top-level statement declares',
      framework: 'react',
      code: `${head}if (typeof window !== 'undefined') { var flag: unknown = globalThis.length }
export const Page = () => <Hydrate><button onClick={() => { flag = 1 }}>{String(flag)}</button></Hydrate>`,
    },
    {
      name: 'with a ref of a let declared outside two nested boundaries (Solid)',
      framework: 'solid',
      // The nested boundary splits.
      chunks: 1,
      code: `${solidHead}export function Page() {
  let input
  return <Hydrate when={load()}><section><Hydrate when={load()}><input ref={input} /></Hydrate></section></Hydrate>
}`,
    },
    // The reader still splits, copying the let (KNOWN-BUGS.md).
    {
      name: 'assigning a module let only another boundary reads',
      framework: 'react',
      code: `${head}let counter = 0
export function Page() {
  return (
    <div>
      <Hydrate when={load()}><button onClick={() => { counter += 1 }}>inc</button></Hydrate>
      <Hydrate when={load()}><button onClick={() => console.log(counter)}>read</button></Hydrate>
    </div>
  )
}`,
      chunks: 1,
    },
    {
      name: 'with a Solid ref naming a module let in a helper only the children render',
      framework: 'solid',
      code: `${solidHead}let box: HTMLElement | undefined
function Helper() {
  return <div ref={box} />
}
export function Page() {
  return <><Hydrate when={load()}><Helper /></Hydrate><button onClick={() => console.log(box)} /></>
}`,
    },
    {
      name: 'with a Solid ref naming a module let holding a callback the module reassigns',
      framework: 'solid',
      code: `${solidHead}export let paint = (el: HTMLElement) => {
  el.dataset.painted = 'let'
}
export function clear() {
  paint = undefined as any
}
export function Page() {
  return <><Hydrate when={load()}><b ref={paint}>a</b></Hydrate><button onClick={() => console.log(paint)} /></>
}`,
    },
  ] as const)(
    'client: children $name stay in place with one warning',
    async (row) => {
      const { framework, code } = row
      const start = framework === 'solid' ? solidHost.start : hosts.start
      const startCase = await start.case({ 'module.tsx': code })
      await expectNotSplit(
        startCase,
        code,
        (row as { at?: string }).at ?? '<Hydrate',
        (row as { chunks?: number }).chunks,
      )
    },
  )

  test('client: a Solid ref in the children naming a module let binds the let the module reads', async () => {
    const code = `${solidHead}import { createSignal, onMount } from 'solid-js'
export let field: HTMLInputElement | undefined
function Run(props: { fn: () => void }) {
  onMount(() => props.fn())
  return null
}
export function Page() {
  const [read, setRead] = createSignal('none')
  const check = () => setRead(field ? field.value : 'unset')
  return (
    <div>
      <output>{read()}</output>
      <Hydrate when={load()}><input ref={field} value="typed" /><Run fn={check} /></Hydrate>
    </div>
  )
}`
    const startCase = await solidHost.start.case({ 'module.tsx': code })
    const failure = await compileError(startCase, 'client')
    if (failure !== undefined) {
      expectCompileError(failure, { source: code, at: '<Hydrate' })
      return
    }
    const mounted = await solidHost.mount(code)
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('<output>typed</output>')
  })

  test.each([
    {
      name: 'a module let holding a callback',
      code: `${solidHead}export let paint = (el: HTMLElement) => {
  el.dataset.painted = 'let'
}
const stamp = (el: HTMLElement) => {
  el.dataset.stamped = 'const'
}
export function Page() {
  return <Hydrate when={load()}><b ref={paint}>a</b><i ref={stamp}>b</i></Hydrate>
}`,
      shows: ['data-painted="let"', 'data-stamped="const"'],
    },
    {
      name: 'a module let only the children use',
      code: `${solidHead}import { onMount } from 'solid-js'
let el: HTMLElement | undefined
function Run(props: { fn: () => void }) {
  onMount(() => props.fn())
  return null
}
export function Page() {
  return <Hydrate when={load()}><b ref={el}>a</b><Run fn={() => { el!.dataset.bound = 'yes' }} /></Hydrate>
}`,
      shows: ['data-bound="yes"'],
    },
    {
      name: "a module let the module reads, the ref in the server's half of an isomorphic fn",
      code: `import { Hydrate, createIsomorphicFn } from '@tanstack/solid-start'
import { load } from '@tanstack/solid-start/hydration'
let box: HTMLElement | undefined
export function Page() {
  return <><Hydrate when={load()}>{createIsomorphicFn().server(() => <div ref={box} />).client(() => <p>client</p>)()}</Hydrate><output>{String(box)}</output></>
}`,
      shows: ['<p>client</p>'],
    },
    {
      name: 'a module let holding a callback that only a server-only fn reassigns',
      code: `import { Hydrate, createServerOnlyFn } from '@tanstack/solid-start'
import { load } from '@tanstack/solid-start/hydration'
export let paint = (el: HTMLElement) => {
  el.dataset.painted = 'let'
}
export const reset = createServerOnlyFn(() => {
  paint = (el: HTMLElement) => {
    el.dataset.painted = 'changed'
  }
})
export function Page() {
  return <Hydrate when={load()}><b ref={paint}>a</b></Hydrate>
}`,
      shows: ['data-painted="let"'],
    },
    {
      name: "a module let holding a callback that only an isomorphic fn's server half reassigns",
      code: `import { Hydrate, createIsomorphicFn } from '@tanstack/solid-start'
import { load } from '@tanstack/solid-start/hydration'
export let paint = (el: HTMLElement) => {
  el.dataset.painted = 'let'
}
export const reset = createIsomorphicFn()
  .server(() => {
    paint = (el: HTMLElement) => {
      el.dataset.painted = 'changed'
    }
  })
  .client(() => {})
export function Page() {
  return <Hydrate when={load()}><b ref={paint}>a</b></Hydrate>
}`,
      shows: ['data-painted="let"'],
    },
  ])(
    'Solid: split children with $name build and bind it',
    async ({ code, shows }) => {
      const mounted = await solidHost.mount(code)
      expect(mounted.errors).toEqual([])
      for (const text of shows) {
        expect(mounted.html).toContain(text)
      }
      expect(mounted.lazy).not.toEqual([])
    },
  )

  // Split, the callback would read a snapshot of the let.
  test.each([
    { form: 'directly', read: '<b>{label}</b>', chunks: 0 },
    {
      form: 'through a nested boundary',
      read: '<Hydrate when={load()}><b>{label}</b></Hydrate>',
      chunks: 1,
    },
  ])(
    'client: a render callback reading a let the component reassigns, $form, stays in place with one warning at the read',
    async ({ read, chunks }) => {
      const code = `${head}import { useEffect, type ReactNode } from 'react'
function Reveal(props: { children: () => ReactNode }) {
  return <section>{props.children()}</section>
}
export function Page() {
  let label = 'before'
  useEffect(() => {
    label = 'after'
  }, [])
  return <Hydrate when={load()}><Reveal>{() => ${read}}</Reveal></Hydrate>
}`
      const startCase = await hosts.start.case({ 'module.tsx': code })
      await expectNotSplit(startCase, code, 'label}</b>', chunks)
    },
  )
})

describe('nested boundaries', () => {
  test('a nested boundary and a later sibling hydrate with the ids the server renders', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `${head}import { idle, interaction } from '@tanstack/react-start/hydration'
import { NestedButton, Outer, Sibling } from './widgets'
export function Page() {
  return (
    <>
      <Hydrate when={idle()}>
        <Outer />
        <Hydrate when={interaction()}>
          <NestedButton />
        </Hydrate>
      </Hydrate>
      <Hydrate when={idle()}>
        <Sibling />
      </Hydrate>
    </>
  )
}`,
      {
        files: {
          './widgets': `export const Outer = () => <section>Outer</section>
export const NestedButton = () => <button>Nested</button>
export const Sibling = () => <aside>Sibling</aside>`,
        },
      },
    )
    expect(client.html).toContain('<section>Outer</section>')
    expect(client.html).toContain('<button>Nested</button>')
    expect(client.html).toContain('<aside>Sibling</aside>')
  })
})

describe('which elements are boundaries', () => {
  test('a renamed import of Hydrate is a boundary', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `import { Hydrate as HW } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { SearchBox } from './search'
export function Page() {
  return (
    <HW when={interaction({ events: 'focusin' })}>
      <SearchBox />
    </HW>
  )
}`,
      { files: { './search': `export const SearchBox = () => <input />` } },
    )
    expect(client.html).toContain('<input>')
    expect(client.loaded).not.toContain('./search')
    expect(client.lazy).toContain('./search')
  })

  // SPEC J5.1
  test.each([
    {
      name: 'a named re-export',
      imports: `import { Hydrate } from './ui'`,
      tag: 'Hydrate',
      ui: `export { Hydrate } from '@tanstack/react-start'`,
    },
    {
      name: '`export *` of a module exporting its import',
      imports: `import { Hydrate } from './ui'`,
      tag: 'Hydrate',
      ui: `export * from './inner'`,
    },
    {
      name: 'a namespace of the barrel',
      imports: `import * as UI from './ui'`,
      tag: 'UI.Hydrate',
      ui: `export * from './inner'`,
    },
  ])(
    'a Hydrate the app re-exports ($name) is a boundary',
    async ({ imports, tag, ui }) => {
      const { client } = await expectRendersLikeSource(
        hosts,
        `${imports}
import { interaction } from '@tanstack/react-start/hydration'
import { SearchBox } from './search'
export function Page() {
  return (
    <${tag} when={interaction({ events: 'focusin' })}>
      <SearchBox />
    </${tag}>
  )
}`,
        {
          files: {
            './search': `export const SearchBox = () => <input />`,
            './ui': ui,
            './inner': `import { Hydrate } from '@tanstack/react-start'\nexport { Hydrate }`,
          },
        },
      )
      expect(client.html).toContain('<input>')
      expect(client.loaded).not.toContain('./search')
      expect(client.lazy).toContain('./search')
    },
  )

  // Not followed: Vite loads packages without the compiler.
  test('a Hydrate a package re-exports hydrates like the source', async () => {
    const { client } = await expectRendersLikeSource(
      hosts,
      `import { Hydrate } from 'ui-kit'
import { interaction } from '@tanstack/react-start/hydration'
import { SearchBox } from './search'
export function Page() {
  return (
    <Hydrate when={interaction({ events: 'focusin' })}>
      <SearchBox />
    </Hydrate>
  )
}`,
      {
        files: {
          './search': `export const SearchBox = () => <input />`,
          'node_modules/ui-kit/package.json': JSON.stringify({
            name: 'ui-kit',
            type: 'module',
            exports: './index.js',
          }),
          'node_modules/ui-kit/index.js': `export { Hydrate } from '@tanstack/react-start'\n`,
        },
        split: false,
      },
    )
    expect(client.html).toContain('<input>')
  })

  describe('elements that are not the Start Hydrate', () => {
    /** An app component named `Hydrate` rendering its props, fallback and children. */
    const foreign = `import { createElement } from 'react'
export const Hydrate = ({ children, ...props }) =>
  createElement(
    'div',
    {
      'data-props': JSON.stringify(props, (key, value) =>
        typeof value === 'function'
          ? typeof value
          : key === 'fallback'
            ? 'rendered'
            : value,
      ),
    },
    props.fallback,
    children,
  )
`
    /** `foreign` as a package of the app (`not-tanstack-start`). */
    const foreignPackage = {
      'node_modules/not-tanstack-start/package.json': JSON.stringify({
        name: 'not-tanstack-start',
        type: 'module',
        exports: './index.js',
      }),
      'node_modules/not-tanstack-start/index.js': foreign,
    }

    test.each([
      {
        name: 'a global Hydrate',
        code: `export function Page() {
  return (
    <Hydrate when={visible()} fallback={<p>fallback-marker</p>}>
      <p>No transform</p>
    </Hydrate>
  )
}`,
        files: { './foreign': foreign },
        setup: `import { Hydrate } from './foreign'
Object.assign(globalThis, { Hydrate, visible: () => 'v' })
export const cleanup = ['Hydrate', 'visible']`,
        render: undefined,
      },
      {
        name: 'a Hydrate of another package',
        code: `import { Hydrate } from 'not-tanstack-start'
import { visible } from '@tanstack/react-start/hydration'
export function Page() {
  return (
    <Hydrate when={visible()} fallback={<p>fallback-marker</p>}>
      <p>No transform</p>
    </Hydrate>
  )
}`,
        files: foreignPackage,
        setup: undefined,
        render: undefined,
      },
      // SPEC J5.1, G15
      {
        name: 'a Hydrate member of a namespace of another package',
        code: `import * as Start from 'not-tanstack-start'
import { visible } from '@tanstack/react-start/hydration'
export function Page() {
  return (
    <Start.Hydrate when={visible()} fallback={<p>fallback-marker</p>}>
      <p>No transform</p>
    </Start.Hydrate>
  )
}`,
        files: foreignPackage,
        setup: undefined,
        render: undefined,
      },
      {
        name: 'a Hydrate member of a local shadowing the Start namespace',
        code: `import * as Start from '@tanstack/react-start'
import { visible } from '@tanstack/react-start/hydration'
import type { ComponentType } from 'react'
export const startHydrate = Start.Hydrate
export function Page({ Start }: { Start: { Hydrate: ComponentType<any> } }) {
  return (
    <Start.Hydrate when={visible()} fallback={<p>fallback-marker</p>}>
      <p>No transform</p>
    </Start.Hydrate>
  )
}`,
        files: { './foreign': foreign },
        setup: `import { Hydrate } from './foreign'
globalThis.__foreign = { Hydrate }
export const cleanup = ['__foreign']`,
        render: 'h(m.Page, { Start: globalThis.__foreign })',
      },
    ])('$name is left alone', async ({ code, files, setup, render }) => {
      const options = { files, setup, render }
      const source = await renderSource(hosts, code, options)
      expect(source.html).toContain('<p>fallback-marker</p><p>No transform</p>')
      expect((await renderServer(hosts, code, options)).html).toBe(source.html)
      const client = await renderClient(hosts, code, options)
      expectHydratedCleanly(client)
      expect(client.html).toBe(source.html)
      expect(client.lazy).toEqual([])
    })
  })

  test('Solid: a Hydrate of @tanstack/solid-start splits with the Solid packages', async () => {
    const mounted =
      await solidHost.mount(`import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
export function Page() {
  return (
    <Hydrate when={visible()}>
      <Widget title="Hello" />
    </Hydrate>
  )
}
function Widget(props: { title: string }) {
  return <p>{props.title}</p>
}`)
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('<p>Hello</p>')
    expect(mounted.lazy).not.toEqual([])
    const isReact = (name: string) =>
      /^(?:\/node_modules\/\.vite\/deps\/)?(react|react-dom)(?:[_/.]|$)|@tanstack\/react-/.test(
        name,
      )
    expect(mounted.lazy.filter(isReact)).toEqual([])
    expect(mounted.loads.filter(isReact)).toEqual([])
    expect(mounted.serverLoads.filter(isReact)).toEqual([])
  })

  test('Solid: a directive of the component the children use runs in the split children', async () => {
    const mounted =
      await solidHost.mount(`import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
export function Page() {
  const mark = (el: HTMLElement, value: () => string) => {
    el.dataset.mark = value()
  }
  return (
    <Hydrate when={visible()}>
      <p use:mark={'MARK_DIRECTIVE'}>child</p>
    </Hydrate>
  )
}`)
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('data-mark="MARK_DIRECTIVE"')
    expect(mounted.lazy).not.toEqual([])
  })

  // A classic JSX pragma names a local the children capture: the element
  // names stay as written (the pragma is no reference a capture rewrites).
  test('Solid: children under a `@jsx` pragma naming a captured local split', async () => {
    const mounted = await solidHost.mount(`/** @jsx h */
import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
export function Page() {
  const h = () => 'MARK_LOCAL'
  return (
    <Hydrate when={visible()}>
      <div>{h()}</div>
    </Hydrate>
  )
}`)
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('<div>MARK_LOCAL</div>')
    expect(mounted.lazy).not.toEqual([])
  })

  test('Solid: a Hydrate the app re-exports splits', async () => {
    const mounted = await solidHost.mount(
      `import { Hydrate } from './ui'
import { visible } from '@tanstack/solid-start/hydration'
export function Page() {
  return (
    <Hydrate when={visible()}>
      <p>Hello</p>
    </Hydrate>
  )
}`,
      { './ui': `export { Hydrate } from '@tanstack/solid-start'` },
    )
    expect(mounted.errors).toEqual([])
    expect(mounted.html).toContain('<p>Hello</p>')
    expect(mounted.lazy).not.toEqual([])
  })
})

test('client: a chunk loaded with the edited source before the parent is compiled again renders the new children', async () => {
  const source = (text: string) => `${head}export function Page() {
  return <Hydrate when={load()}><p>${text}</p></Hydrate>
}`
  const started = await startEditHost()
  const files = await editableFiles(started, source('Old'))
  const render = async () => {
    const rendered = await renderClient(started, '', {
      target: files.target,
      freshPage: true,
    })
    expectHydratedCleanly(rendered)
    return rendered.html
  }
  expect(await render()).toContain('<p>Old</p>')
  await files.edit(source('New'))
  expect(await render()).toContain('<p>New</p>')
})

test('a fallback spread shared with an aside keeps the aside on server and client', async () => {
  const { server, client } = await expectRendersLikeSource(
    hosts,
    `${head}
const opts = { when: load(), fallback: <b>wait</b> }
export function Page() {
  return <><Hydrate {...opts}><p>ready</p></Hydrate><aside>{opts.fallback}</aside></>
}`,
  )
  expect(server.html).toContain('<aside><b>wait</b></aside>')
  expect(client.html).toContain('<aside><b>wait</b></aside>')
})
