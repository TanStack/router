/**
 * `<Hydrate>` pages of a Solid Start app in a real browser, per bundler: the
 * Solid twin of hydrate-pages-react.ts for boundary identities (SPEC J5.4),
 * recognition (J5.1), the client-mount fallback (J5.3), `prefetch` (J5.2) and
 * parent updates (J5.8: a Solid read must not be frozen).
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import {
  barrelRows,
  buildHydrationApp,
  deferredUntilFocus,
  hydrateBarrelFiles,
  hydrateBarrelFixtures,
  isomorphicServerWritePage,
  isomorphicServerWriteScript,
  loadedOnInteraction,
  updatesExpected,
  updatesScript,
} from './hydrate-pages'
import type { HydrateOptions, HydrationApp } from './hydrate-pages'
import type { StartBundler } from '../build-harness'

const counterFile = `import { createSignal } from 'solid-js'
export function Counter(props: { label: string }) {
  const [clicks, setClicks] = createSignal(0)
  return <button data-label={props.label} onClick={() => setClicks(clicks() + 1)}>{props.label + ':' + clicks()}</button>
}
`

const themeFile = `import { createContext } from 'solid-js'
export const Theme = createContext<() => string>(() => 'no-provider')
`

const head = `import { Hydrate } from '@tanstack/solid-start'
import { idle, interaction, visible } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
`

function updatesPage(split: string, inRow = false) {
  const boundary = (values: string) =>
    `<Hydrate when={interaction()} prefetch={async ({ preload }) => { await preload() }}${split}>
            <Item ${values} />
          </Hydrate>`
  return `import { Hydrate } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { For, createSignal, useContext } from 'solid-js'
import { Theme } from '../theme'
function Item(props: { name: string; count: number; tag: string; onPick: () => void }) {
  const theme = useContext(Theme)
  return <button data-item={props.name} onClick={() => props.onPick()}>{[props.name, props.count, theme(), props.tag].join('|')}</button>
}
${
  inRow
    ? `function Row(props: { name: string; count: number; tag: string; onPick: () => void }) {
  return (
    ${boundary('name={props.name} count={props.count} tag={props.tag} onPick={() => props.onPick()}')}
  )
}
`
    : ''
}export function Page() {
  const [count, setCount] = createSignal(0)
  const [theme, setTheme] = createSignal('light')
  const [items, setItems] = createSignal(['a', 'b'])
  const [picked, setPicked] = createSignal('none')
  const ref = () => 'r' + count()
  return (
    <Theme.Provider value={theme}>
      <button data-label="inc" onClick={() => setCount(count() + 1)}>inc</button>
      <button data-label="theme" onClick={() => setTheme(theme() === 'light' ? 'dark' : 'light')}>theme</button>
      <button data-label="reverse" onClick={() => setItems([...items()].reverse())}>reverse</button>
      <output>{picked()}</output>
      <For each={items()}>
        {(item) => (
          ${
            inRow
              ? `<Row name={item} count={count()} tag={ref()} onPick={() => setPicked(item + ':' + count() + ':' + theme())} />`
              : boundary(
                  `name={item} count={count()} tag={ref()} onPick={() => setPicked(item + ':' + count() + ':' + theme())}`,
                )
          }
        )}
      </For>
    </Theme.Provider>
  )
}`
}

function letRefPage(split: string, ref = 'input') {
  return `${head}import { createSignal } from 'solid-js'
export function Page() {
  let input: HTMLInputElement | undefined
  const [read, setRead] = createSignal('none')
  return (
    <div>
      <button data-read onClick={() => setRead(input ? input.value : 'unset')}>read</button>
      <output>{read()}</output>
      <Hydrate when={interaction()}${split}><input ref={${ref}} value="typed" /><Counter label="child" /></Hydrate>
    </div>
  )
}`
}

function lateRefPage(split: string) {
  return `${head}import { Show, createSignal } from 'solid-js'
export function Page() {
  const [editing, setEditing] = createSignal(false)
  const [read, setRead] = createSignal('none')
  let field: HTMLInputElement | undefined
  return (
    <div>
      <Hydrate when={idle()}${split}><button data-read onClick={() => setRead(field ? field.value : 'missing')}>read</button><Counter label="child" /></Hydrate>
      <button data-edit onClick={() => setEditing(true)}>edit</button>
      <Show when={editing()}><input ref={field} value="draft" /></Show>
      <output>{read()}</output>
    </div>
  )
}`
}

function directivePage(where: 'module' | 'component') {
  const tip = `function tip(el: HTMLElement) {
  el.dataset.tip = '${where}'
}
`
  return `${head}${where === 'module' ? tip : ''}export function Page() {
  ${where === 'component' ? tip : ''}return <Hydrate when={idle()}><span use:tip><Counter label="child" /></span></Hydrate>
}`
}

function captureOnlyPage(setup: string, children: string, nested = false) {
  const inner = `<Hydrate when={idle()}>${children}<Counter label="child" /></Hydrate>`
  return `${head}import { ErrorBoundary } from 'solid-js'
import { createIsomorphicFn } from '@tanstack/solid-start'
export function Page() {
  ${setup}
  return <ErrorBoundary fallback={(error) => <p data-error>{String(error)}</p>}>${nested ? `<Hydrate when={idle()}><section>${inner}</section></Hydrate>` : inner}</ErrorBoundary>
}`
}
const iso = (server: string, client: string) =>
  `{createIsomorphicFn().server(() => ${server}).client(() => ${client})()}`
const paint = (value: string) =>
  `(el: HTMLElement) => { el.dataset.painted = '${value}' }`

const readCaptureOnly = `const counter = () => root.querySelector('button[data-label="child"]')
const error = () => root.querySelector('[data-error]')
await waitFor(() => error() || counter())
await clickUntil(() => counter() ?? root, () => error() || counter().textContent === 'child:1')
const b = root.querySelector('b')
return { error: error()?.textContent ?? null, text: b?.textContent ?? null, painted: b?.dataset.painted ?? null }`

/**
 * Mounted with the app instead, Solid's `Hydrate` treats the mount as the
 * initial hydration and keeps server HTML a mounted page has not.
 */
function afterHydration(setup: string, boundary: string) {
  return `${head}import { Show } from 'solid-js'
import { useHydrated } from '@tanstack/solid-router'
${setup}export function Page() {
  const hydrated = useHydrated()
  return <Show when={hydrated()}>${boundary}</Show>
}`
}

const fixtures: Record<string, string> = {
  nested: `${head}export function Page() {
  return (
    <>
      <Hydrate when={visible()}>
        <Counter label="outer" />
        <Hydrate when={interaction()}>
          <Counter label="nested" />
        </Hydrate>
      </Hydrate>
      <Hydrate when={idle()}>
        <Counter label="sibling" />
      </Hydrate>
    </>
  )
}`,
  repeated: `${head}import { For } from 'solid-js'
export function Page(props: { items: Array<string> }) {
  return <ul><For each={props.items}>{(item) => <li><Hydrate when={idle()}><Counter label={item} /></Hydrate></li>}</For></ul>
}`,
  conditionals: `${head}import { Show } from 'solid-js'
export function Page(props: { flag: boolean; items: Array<string> }) {
  return <div>
    <Show when={props.flag} fallback={<Hydrate when={idle()}><Counter label="no" /></Hydrate>}><Hydrate when={idle()}><Counter label="yes" /></Hydrate></Show>
    {props.flag && <Hydrate when={idle()}><Counter label="and" /></Hydrate>}
    {props.items.map((item) => <Hydrate when={idle()}><Counter label={'arrow' + item} /></Hydrate>)}
  </div>
}`,
  renamed: `import { Hydrate as HW } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <HW when={interaction()}><Counter label="search" /></HW>
}`,
  namespace: `import * as Start from '@tanstack/solid-start'
import { idle } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <div><Start.Hydrate when={idle()}><Counter label="namespace" /></Start.Hydrate><Start.Hydrate when={idle()}><Counter label="second" /></Start.Hydrate></div>
}`,
  namespaceGated: `import * as Start from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <Start.Hydrate when={interaction()}><Counter label="child" /></Start.Hydrate>
}`,
  gated: `${head}export function Page() {
  return <Hydrate when={interaction()}><Counter label="child" /></Hydrate>
}`,
  destructured: `import * as Start from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { Counter } from '../counter'
const { Hydrate } = Start
export function Page() {
  return <Hydrate when={interaction({ events: 'focusin' })}><Counter label="child" /></Hydrate>
}`,
  splitFalse: `${head}export function Page() {
  return <div><Hydrate when={idle()}><section><Hydrate when={idle()} split={false}><Counter label="inline" /></Hydrate></section></Hydrate><Hydrate when={idle()}><Counter label="second" /></Hydrate></div>
}`,
  dynamicSplit: `${head}export function Page(props: { flag: boolean }) {
  return <div><Hydrate when={idle()} split={props.flag}><Counter label="dynamic" /></Hydrate><Hydrate when={idle()}><Counter label="after" /></Hydrate></div>
}`,
  latestLet: `${head}export function Page(props: { active: boolean }) {
  let label = 'first'
  if (props.active) {
    label = 'second'
  }
  return <Hydrate when={idle()}><Counter label={label} /></Hydrate>
}`,
  prefetch: `${head}export function Page() {
  return <div><Hydrate when={interaction()}><Counter label="other" /></Hydrate><Hydrate when={interaction()} prefetch={idle({ timeout: 100 })}><Counter label="child" /></Hydrate></div>
}`,
  fallbackDirect: afterHydration(
    '',
    `<Hydrate when={visible()} fallback={<p>fallback-marker</p>}><Counter label="child" /></Hydrate>`,
  ),
  fallbackSpread: afterHydration(
    `const props = { when: visible(), fallback: <p>fallback-marker</p> }\n`,
    `<Hydrate {...props}><Counter label="child" /></Hydrate>`,
  ),
  fallbackModuleElement: afterHydration(
    `const fallback = <p>fallback-marker</p>\n`,
    `<Hydrate when={visible()} fallback={fallback}><Counter label="child" /></Hydrate>`,
  ),
  updates: updatesPage(''),
  updatesReference: updatesPage(' split={false}'),
  updatesProps: updatesPage('', true),
  updatesPropsReference: updatesPage(' split={false}', true),
  letRef: letRefPage(''),
  letRefReference: letRefPage(' split={false}'),
  letRefNonNull: letRefPage('', 'input!'),
  letRefCast: letRefPage('', 'input as HTMLInputElement'),
  letRefParens: letRefPage('', '(input)'),
  receivers: `${head}import { createClientOnlyFn, createIsomorphicFn } from '@tanstack/solid-start'
import { createSignal } from 'solid-js'
const input = {
  cb(this: unknown) {
    return this === undefined ? 'unbound' : 'bound'
  },
}
export function Page() {
  const cb = input.cb
  const [shown, setShown] = createSignal('none')
  return (
    <Hydrate when={idle()}>
      <button
        data-label="receivers"
        onClick={() =>
          setShown(
            [
              cb(),
              createClientOnlyFn(cb)(),
              createClientOnlyFn((cb))(),
              createClientOnlyFn(cb as any)(),
              createClientOnlyFn(createClientOnlyFn(cb))(),
              createIsomorphicFn().client(cb)(),
              createClientOnlyFn(cb)\`x\`,
            ].join(':'),
          )
        }
      >
        {shown()}
      </button>
    </Hydrate>
  )
}`,
  statements: `${head}import { createSignal } from 'solid-js'
export function Page() {
  const [count, setCount] = createSignal(0)
  const [open, setOpen] = createSignal(false)
  return (
    <Hydrate when={idle()}>
      <button
        data-label="statements"
        onClick={() => {
          setCount(count() + 1)
          setOpen(true)
        }}
      >
        {'statements:' + (open() ? count() : 0)}
      </button>
    </Hydrate>
  )
}`,
  directiveModule: directivePage('module'),
  directiveComponent: directivePage('component'),
  isomorphicServerWrite: isomorphicServerWritePage('solid'),
  lateRef: lateRefPage(''),
  lateRefReference: lateRefPage(' split={false}'),
  directiveServerHalf: captureOnlyPage(
    `function paint(el: HTMLElement) { el.dataset.painted = 'server-directive-canary' }`,
    iso('<b use:paint>ok</b>', '<b>ok</b>'),
  ),
  directiveClientHalf: captureOnlyPage(
    `function paint(el: HTMLElement) { el.dataset.painted = 'client-directive-mark' }`,
    iso('<b>ok</b>', '<b use:paint>ok</b>'),
  ),
  refServerHalfNested: captureOnlyPage(
    `let paint = ${paint('server-ref-canary')}`,
    iso('<b ref={paint}>ok</b>', '<b>ok</b>'),
    true,
  ),
  refClientHalf: captureOnlyPage(
    `let paint = ${paint('client-ref-mark')}`,
    iso('<b>ok</b>', '<b ref={paint}>ok</b>'),
  ),
  refLetFunction: captureOnlyPage(
    `let paint = ${paint('ref')}`,
    '<b ref={paint}>ok</b>',
  ),
  refLetElement: captureOnlyPage(
    'let el: HTMLElement | undefined',
    '<b ref={el}>ok</b>',
  ),
}

const clickEveryCounter = `const counters = () => [...root.querySelectorAll('button[data-label]')]
for (const label of counters().map((button) => button.dataset.label)) {
  const button = () => root.querySelector('button[data-label="' + label + '"]')
  await clickUntil(button, () => button().textContent === label + ':1')
}
return counters().map((button) => button.textContent)`

const readLateRef = `const counter = () => root.querySelector('button[data-label="child"]')
await clickUntil(counter, () => counter().textContent === 'child:1')
root.querySelector('button[data-edit]').click()
await waitFor(() => root.querySelector('input'))
root.querySelector('button[data-read]').click()
await waitFor(() => root.querySelector('output').textContent !== 'none')
return root.querySelector('output').textContent`

export function solidPageSuite(bundler: StartBundler) {
  let app: HydrationApp

  const openApp = closeAfterAll()
  beforeAll(async () => {
    app = await openApp(() =>
      buildHydrationApp({
        framework: 'solid',
        bundler,
        fixtures: { ...fixtures, ...hydrateBarrelFixtures('solid') },
        files: {
          'src/counter.tsx': counterFile,
          'src/theme.tsx': themeFile,
          ...hydrateBarrelFiles('solid'),
        },
      }),
    )
  }, 60_000)

  async function expectChildrenHydrate(
    name: string,
    labels: Array<string>,
    options: HydrateOptions = {},
  ) {
    const page = await app.hydrate(name, {
      script: clickEveryCounter,
      ...options,
    })
    for (const label of labels) {
      expect(page.serverHtml).toContain(`>${label}:0<`)
    }
    expect({ clicked: page.result, consoleErrors: page.consoleErrors }).toEqual(
      {
        clicked: labels.map((label) => `${label}:1`),
        consoleErrors: [],
      },
    )
    return page
  }

  describe('boundaries hydrate the HTML the server rendered', () => {
    test('a nested boundary and a later sibling', async () => {
      await expectChildrenHydrate('nested', ['outer', 'nested', 'sibling'])
    })

    test('repeated instances of one boundary each hydrate their own children', async () => {
      const page = await expectChildrenHydrate('repeated', ['a', 'b', 'c'], {
        props: { items: ['a', 'b', 'c'] },
      })
      expect(page.requested).not.toEqual([])
    })

    test.each([
      { props: { flag: true, items: ['x'] }, labels: ['yes', 'and', 'arrowx'] },
      { props: { flag: false, items: ['x'] }, labels: ['no', 'arrowx'] },
    ])(
      'boundaries in conditionals and callbacks: $props.flag',
      async ({ props, labels }) => {
        await expectChildrenHydrate('conditionals', labels, { props })
      },
    )

    test('a split={false} boundary nested in another, and a later boundary', async () => {
      await expectChildrenHydrate('splitFalse', ['inline', 'second'])
    })

    test.each([true, false])(
      'a dynamic split={flag} (%s) and a later boundary',
      async (flag) => {
        await expectChildrenHydrate('dynamicSplit', ['dynamic', 'after'], {
          props: { flag },
        })
      },
    )

    test('a handler of statements without semicolons runs each of them', async () => {
      await expectChildrenHydrate('statements', ['statements'])
    })

    test('a captured function called in the children, directly and through client-only and isomorphic fns, gets no receiver', async () => {
      const page = await app.hydrate('receivers', {
        script: `const button = () => root.querySelector('button[data-label="receivers"]')
await clickUntil(button, () => button().textContent !== 'none')
return button().textContent`,
      })
      expect({
        shown: page.result,
        consoleErrors: page.consoleErrors,
      }).toEqual({
        shown: Array(7).fill('unbound').join(':'),
        consoleErrors: [],
      })
    })

    test('a write in the server implementation of an isomorphic fn in the children', async () => {
      const page = await app.hydrate('isomorphicServerWrite', {
        script: isomorphicServerWriteScript,
      })
      expect(page.serverHtml).toMatch(/<p[^>]*data-value[^>]*>1<\/p>/)
      expect({
        hydrated: page.result,
        consoleErrors: page.consoleErrors,
      }).toEqual({ hydrated: ['child:1', '1'], consoleErrors: [] })
    })

    test('children reading a let reassigned before the boundary show its latest value', async () => {
      await expectChildrenHydrate('latestLet', ['second'], {
        props: { active: true },
      })
    })

    test.each([
      { where: 'module', fixture: 'directiveModule' },
      { where: 'component', fixture: 'directiveComponent' },
    ])(
      'split children run a directive declared in the $where',
      async ({ where, fixture }) => {
        const page = await app.hydrate(fixture, {
          script: `return root.querySelector('span').dataset.tip ?? 'none'`,
        })
        expect({
          tip: page.result,
          consoleErrors: page.consoleErrors,
        }).toEqual({ tip: where, consoleErrors: [] })
      },
    )
  })

  describe('locals the children use only through a directive or a ref', () => {
    test.each([
      {
        fixture: 'directiveServerHalf',
        how: 'a directive in the server implementation of an isomorphic fn',
        painted: null,
      },
      {
        fixture: 'directiveClientHalf',
        how: 'a directive in the client implementation of an isomorphic fn',
        painted: 'client-directive-mark',
      },
      {
        fixture: 'refServerHalfNested',
        how: 'a ref in the server implementation of an isomorphic fn, under two boundaries',
        painted: null,
      },
      {
        fixture: 'refClientHalf',
        how: 'a ref in the client implementation of an isomorphic fn',
        painted: 'client-ref-mark',
      },
      {
        fixture: 'refLetFunction',
        how: 'a ref naming a let holding a function',
        painted: 'ref',
      },
      {
        fixture: 'refLetElement',
        how: 'a ref of a let nothing else reads',
        painted: null,
      },
    ] as const)('$how', async ({ fixture, painted }) => {
      for (const mode of ['hydrate', 'mount'] as const) {
        const page = await app.hydrate(fixture, {
          mode,
          script: readCaptureOnly,
        })
        expect({
          mode,
          shown: page.result,
          consoleErrors: page.consoleErrors,
        }).toEqual({
          mode,
          shown: { error: null, text: 'ok', painted },
          consoleErrors: [],
        })
      }
    })

    test.each([
      { canary: 'server-directive-canary', mark: 'client-directive-mark' },
      { canary: 'server-ref-canary', mark: 'client-ref-mark' },
    ])('the client ships no $canary', ({ canary, mark }) => {
      const shipped = (marker: string) => {
        const { eager, lazy } = app.build.client.locate(marker)
        return eager.length + lazy.length
      }
      expect({ canary: shipped(canary), mark: shipped(mark) > 0 }).toEqual({
        canary: 0,
        mark: true,
      })
    })
  })

  describe('which elements are boundaries, and when code loads', () => {
    // SPEC J5.1, J7.2
    test.each([
      { name: 'a boundary', fixture: 'gated' },
      { name: 'a namespace-imported Start.Hydrate', fixture: 'namespaceGated' },
    ])('$name loads its children when it hydrates', async ({ fixture }) => {
      const page = await app.hydrate(fixture, { script: loadedOnInteraction })
      expect(page.result).toEqual({ beforeClick: 0, loadedByClick: true })
      expect(page.consoleErrors).toEqual([])
    })

    // SPEC J5.1
    test.each(barrelRows)(
      'a Hydrate the app re-exports (%s) loads its children when it hydrates',
      async (name) => {
        const page = await app.hydrate(name, { script: loadedOnInteraction })
        expect({
          result: page.result,
          consoleErrors: page.consoleErrors,
        }).toEqual({
          result: { beforeClick: 0, loadedByClick: true },
          consoleErrors: [],
        })
      },
    )

    test('a barrel resolving to another module in each environment hydrates every boundary the server rendered', async () => {
      await expectChildrenHydrate('barrelPerEnv', ['child', 'after'])
    })

    test('a Hydrate re-exported under another name still defers hydration', async () => {
      const page = await app.hydrate('reexportRenamed', {
        script: deferredUntilFocus,
      })
      expect(page.result).toBe('child:0')
      expect(page.consoleErrors).toEqual([])
    })

    // SPEC 2.2
    test('a Hydrate destructured from the namespace still defers hydration', async () => {
      const page = await app.hydrate('destructured', {
        script: `const button = () => root.querySelector('button')
  button().click()
  await settled()
  const beforeFocus = button().textContent
  button().focus()
  await clickUntil(() => button(), () => button().textContent === 'child:1')
  return beforeFocus`,
      })
      expect(page.result).toBe('child:0')
      expect(page.consoleErrors).toEqual([])
    })

    test('a prefetched boundary loads its own children before any interaction', async () => {
      const page = await app.hydrate('prefetch', {
        script: `const button = (label) => root.querySelector('button[data-label="' + label + '"]')
  // What the prefetch requested before any interaction (a prefetch still
  // loading is not in the resource timeline yet)
  const prefetched = await waitFor(() => requested().length > 0 && requested()).catch(() => [])
  const click = async (label) => {
    const before = requested().length
    await clickUntil(() => button(label), () => button(label).textContent === label + ':1')
    return requested().slice(before)
  }
  const other = await click('other')
  const child = await click('child')
  return { prefetched: prefetched.length > 0, other: other.length > 0, child }`,
      })
      expect(page.result).toEqual({
        prefetched: true,
        other: true,
        child: [],
      })
      expect(page.consoleErrors).toEqual([])
    })
  })

  // SPEC J5.3
  describe('the fallback of a boundary mounted on the client', () => {
    test.each([
      { name: 'fallbackDirect', how: 'a direct fallback' },
      { name: 'fallbackSpread', how: 'a spread used once' },
      { name: 'fallbackModuleElement', how: 'a module-level element' },
    ])('$how shows, then the children', async ({ name }) => {
      const page = await app.hydrate(name, {
        mode: 'mount',
        script: `await waitFor(() => root.querySelector('button'))
  await clickUntil(() => root.querySelector('button'), () => root.querySelector('button').textContent === 'child:1')`,
      })
      const fallbackAt = page.snapshots.findIndex((html) =>
        html.includes('fallback-marker'),
      )
      expect(fallbackAt).toBeGreaterThanOrEqual(0)
      expect(page.snapshots.slice(0, fallbackAt).join()).not.toContain('child:')
      expect(page.html).not.toContain('fallback-marker')
      expect(page.html).toContain('child:1')
      expect(page.consoleErrors).toEqual([])
    })
  })

  describe('the children under parent updates', () => {
    // SPEC J5.8, J5.4: `split={false}` is the reference.
    test.each([
      { name: 'their parent', fixture: 'updates' },
      { name: 'the props of their component', fixture: 'updatesProps' },
    ])(
      'split children follow $name through updates and a reorder, like unsplit ones',
      async ({ fixture }) => {
        const [split, reference] = await Promise.all([
          app.hydrate(fixture, { script: updatesScript }),
          app.hydrate(`${fixture}Reference`, { script: updatesScript }),
        ])
        for (const page of [split, reference]) {
          expect({
            result: page.result,
            consoleErrors: page.consoleErrors,
          }).toEqual({ result: updatesExpected, consoleErrors: [] })
        }
        expect(split.requested).not.toEqual([])
      },
    )

    const readLetRef = `const counter = () => root.querySelector('button[data-label="child"]')
await clickUntil(counter, () => counter().textContent === 'child:1')
root.querySelector('button[data-read]').click()
await settled()
return root.querySelector('output').textContent`
    test('a ref in split children binds the let of their component', async () => {
      const [split, reference] = await Promise.all([
        app.hydrate('letRef', { script: readLetRef }),
        app.hydrate('letRefReference', { script: readLetRef }),
      ])
      expect(
        [split, reference].map((page) => ({
          read: page.result,
          consoleErrors: page.consoleErrors,
        })),
      ).toEqual([
        { read: 'typed', consoleErrors: [] },
        { read: 'typed', consoleErrors: [] },
      ])
    })

    test.each([
      { name: 'an unsplit', fixture: 'lateRefReference' },
      { name: 'a split', fixture: 'lateRef' },
    ])(
      '$name handler reads an element a later ref outside the boundary binds',
      async ({ fixture }) => {
        const page = await app.hydrate(fixture, { script: readLateRef })
        expect({
          read: page.result,
          consoleErrors: page.consoleErrors,
        }).toEqual({ read: 'draft', consoleErrors: [] })
      },
    )

    test.each(['letRefNonNull', 'letRefCast', 'letRefParens'])(
      'a wrapped ref in split children binds the let of their component (%s)',
      async (fixture) => {
        const page = await app.hydrate(fixture, { script: readLetRef })
        expect({
          read: page.result,
          consoleErrors: page.consoleErrors,
        }).toEqual({ read: 'typed', consoleErrors: [] })
      },
    )
  })
}
