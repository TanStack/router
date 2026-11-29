/**
 * `<Hydrate>` pages of a React Start app in a real browser, per bundler: every
 * boundary hydrates the HTML the server rendered and reaches its children (SPEC
 * J5.4), with no recoverable error or hydration warning; also `prefetch` (J5.2,
 * J5.6), a client-only `when` (J5.8), the client-mount fallback (J5.3), server
 * fns from split children (J4.13), recognition (J5.1) and parent updates
 * (J5.8).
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

const counterFile = `import { useState } from 'react'
export function Counter({ label }: { label: string }) {
  const [clicks, setClicks] = useState(0)
  return <button data-label={label} onClick={() => setClicks(clicks + 1)}>{label + ':' + clicks}</button>
}
`

const head = `import { Hydrate } from '@tanstack/react-start'
import { idle, interaction, load, visible } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
`

const themeFile = `import { createContext } from 'react'
export const Theme = createContext('no-provider')
`

function updatesPage(split: string) {
  return `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { useContext, useState } from 'react'
import { Theme } from '../theme'
function Item(props: { name: string; count: number; tag: string; onPick: () => void }) {
  const theme = useContext(Theme)
  return <button data-item={props.name} onClick={props.onPick}>{[props.name, props.count, theme, props.tag].join('|')}</button>
}
export function Page() {
  const [count, setCount] = useState(0)
  const [theme, setTheme] = useState('light')
  const [items, setItems] = useState(['a', 'b'])
  const [picked, setPicked] = useState('none')
  const ref = 'r' + count
  return (
    <Theme.Provider value={theme}>
      <button data-label="inc" onClick={() => setCount(count + 1)}>inc</button>
      <button data-label="theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>theme</button>
      <button data-label="reverse" onClick={() => setItems([...items].reverse())}>reverse</button>
      <output>{picked}</output>
      {items.map((item) => (
        <Hydrate key={item} when={interaction()} prefetch={async ({ preload }) => { await preload() }}${split}>
          <Item name={item} count={count} tag={ref} onPick={() => setPicked(item + ':' + count + ':' + theme)} />
        </Hydrate>
      ))}
    </Theme.Provider>
  )
}`
}

const fixtures: Record<string, string> = {
  // Rsbuild compiles the outer boundary's split code again from the module's
  // source alone.
  nestedGates: `import { Hydrate } from '@tanstack/react-start'
import { load, never } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <Hydrate when={load()}><section><Counter label="outer" /><Hydrate when={never()}><Counter label="inner" /></Hydrate></section></Hydrate>
}`,
  eleven: `${head}export function Page() {
    return <>${Array.from({ length: 11 }, (_, index) => `<Hydrate when={idle()}><Counter label="boundary-${index}" /></Hydrate>`).join('')}</>
  }`,
  edgeSpaces: `${head}export function Page() {
    return <><span data-spacing>A<Hydrate when={load()}> B </Hydrate>C</span><Hydrate when={load()}><Counter label="ready" /></Hydrate></>
  }`,
  sharedFallback: `${head}const opts = { when: idle(), fallback: <b>wait</b> }
export function Page() {
    return <><Hydrate {...opts}><Counter label="child" /></Hydrate><aside>{opts.fallback}</aside></>
  }`,
  hoistedRows: `${head}export function Page() {
    const rows = ['a', 'b']
    const suffix = '-row'
    return <Hydrate when={idle()}><ul>{rows.map(renderRow)}</ul></Hydrate>
    function renderRow(row: string) {
      return <li key={row}><Counter label={row + suffix} /></li>
    }
  }`,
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
  repeated: `${head}export function Page({ items }: { items: Array<string> }) {
  return <ul>{items.map((item) => <li key={item}><Hydrate when={idle()}><Counter label={item} /></Hydrate></li>)}</ul>
}`,
  conditionals: `${head}export function Page({ flag, items }: { flag: boolean; items: Array<string> }) {
  return <div>
    {flag ? <Hydrate when={idle()}><Counter label="yes" /></Hydrate> : <Hydrate when={idle()}><Counter label="no" /></Hydrate>}
    {flag && <Hydrate when={idle()}><Counter label="and" /></Hydrate>}
    {items.map(function (item, idx) { return <Hydrate when={idle()} key={idx}><Counter label={'fn' + item} /></Hydrate> })}
    {items.map((item) => <Hydrate when={idle()} key={item}><Counter label={'arrow' + item} /></Hydrate>)}
  </div>
}
export function Other({ early }: { early: boolean }) {
  if (early) { return <Hydrate when={idle()}><Counter label="early" /></Hydrate> }
  return <Hydrate when={idle()}><Counter label="late" /></Hydrate>
}`,
  switching: `${head}import { useState } from 'react'
export function Page() {
  const [flag, setFlag] = useState(true)
  return <div>
    <button data-label="switch" onClick={() => setFlag(!flag)}>switch</button>
    {flag ? <Hydrate when={idle()}><Counter label="yes" /></Hydrate> : <Hydrate when={idle()}><Counter label="no" /></Hydrate>}
    <Hydrate when={idle()}><Counter label="last" /></Hydrate>
  </div>
}`,
  renamed: `import { Hydrate as HW } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return (
    <HW when={interaction()}>
      <Counter label="search" />
    </HW>
  )
}`,
  namespace: `import * as Start from '@tanstack/react-start'
import { idle } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <div><Start.Hydrate when={idle()}><Counter label="namespace" /></Start.Hydrate><Start.Hydrate when={idle()}><Counter label="second" /></Start.Hydrate></div>
}`,
  splitFalse: `${head}export function Page() {
  return <div><Hydrate when={idle()}><section><Hydrate when={idle()} split={false}><Counter label="inline" /></Hydrate></section></Hydrate><Hydrate when={idle()}><Counter label="second" /></Hydrate></div>
}`,
  dynamicSplit: `${head}export function Page({ flag }: { flag: boolean }) {
  return <div><Hydrate when={idle()} split={flag}><Counter label="dynamic" /></Hydrate><Hydrate when={idle()}><Counter label="after" /></Hydrate></div>
}`,
  capturedChildren: `${head}import type { ReactNode } from 'react'
function Wrap({ children }: { children: ReactNode }) {
  return <Hydrate when={idle()}><div>{children}</div></Hydrate>
}
export function Page() {
  return <Wrap><Counter label="wrapped" /></Wrap>
}`,
  latestLet: `${head}export function Page({ active }: { active: boolean }) {
  let label = 'first'
  if (active) {
    label = 'second'
  }
  return <Hydrate when={idle()}><Counter label={label} /></Hydrate>
}`,
}

const prefetchPage = (
  child: string,
  setup = '',
  app = '',
) => `${head}import type { HydrateOptions } from '@tanstack/react-start'
export function Page(props: any) {
  ${setup}return <div><Hydrate when={interaction()}><Counter label="other" /></Hydrate>${child}</div>
}
${app}`

const prefetchRows = {
  prefetchNone: prefetchPage(
    `<Hydrate when={interaction()}><Counter label="child" /></Hydrate>`,
  ),
  prefetchDirect: prefetchPage(
    `<Hydrate when={interaction()} prefetch={idle({ timeout: 100 })}><Counter label="child" /></Hydrate>`,
  ),
  prefetchSpreadLiteral: prefetchPage(
    `<Hydrate {...{ when: interaction(), prefetch: idle() }}><Counter label="child" /></Hydrate>`,
  ),
  prefetchSpreadConst: prefetchPage(
    `<Hydrate {...opts}><Counter label="child" /></Hydrate>`,
    '',
    `const opts: HydrateOptions = { when: interaction(), prefetch: idle() }`,
  ),
  prefetchComputedKey: prefetchPage(
    `<Hydrate when={interaction()} {...{ [props.name]: idle() }}><Counter label="child" /></Hydrate>`,
    '',
    `export const App = () => <Page name="prefetch" />`,
  ),
  prefetchNestedSpread: prefetchPage(
    `<Hydrate {...{ ...props.rest }}><Counter label="child" /></Hydrate>`,
    '',
    `export const App = () => <Page rest={{ when: interaction(), prefetch: idle() }} />`,
  ),
  prefetchPropsSpread: prefetchPage(
    `<Hydrate {...props}><Counter label="child" /></Hydrate>`,
    '',
    `export const App = () => <Page when={interaction()} prefetch={idle()} />`,
  ),
  prefetchMemberSpread: prefetchPage(
    `<Hydrate {...props.options}><Counter label="child" /></Hydrate>`,
    '',
    `export const App = () => <Page options={{ when: interaction(), prefetch: idle() }} />`,
  ),
  prefetchReassigned: prefetchPage(
    `<Hydrate {...opts}><Counter label="child" /></Hydrate>`,
    `let opts: HydrateOptions = { when: interaction() }
  if (props.eager) {
    opts = { when: interaction(), prefetch: idle() }
  }
  `,
  ),
  prefetchState: `${head}import { useState } from 'react'
export function Page({ split }: { split: boolean }) {
  const [status, setStatus] = useState('idle')
  return (
    <section>
      <p data-status>{status}</p>
      <Hydrate
        when={interaction()}
        prefetch={async ({ preload }) => {
          await preload()
          setStatus('prefetched')
        }}
      >
        <Counter label="child" />
      </Hydrate>
    </section>
  )
}
export function Inline() {
  const [status, setStatus] = useState('idle')
  return (
    <section>
      <p data-status>{status}</p>
      <Hydrate
        when={interaction()}
        split={false}
        prefetch={async ({ preload }) => {
          await preload()
          setStatus('prefetched')
        }}
      >
        <Counter label="child" />
      </Hydrate>
    </section>
  )
}`,
}
const fallbackForms = {
  fallback_direct: `${head}export function Page() {
  return <Hydrate when={visible()} fallback={<p>fallback-marker</p>}><Counter label="child" /></Hydrate>
}`,
  fallback_directSplitFalse: `${head}export function Page() {
  return <Hydrate when={visible()} split={false} fallback={<p>fallback-marker</p>}><Counter label="child" /></Hydrate>
}`,
  fallback_directWithOthers: `${head}export function Page() {
  return <Hydrate when={visible()} prefetch={() => {}} fallback={<p>fallback-marker</p>} onHydrated={() => {}}><Counter label="child" /></Hydrate>
}`,
  fallback_inlineSpread: `${head}export function Page() {
  return <Hydrate {...{ when: visible(), fallback: <p>fallback-marker</p> }}><Counter label="child" /></Hydrate>
}`,
  fallback_parenSpread: `${head}export function Page() {
  return <Hydrate {...({ when: visible(), fallback: <p>fallback-marker</p> })}><Counter label="child" /></Hydrate>
}`,
  fallback_spreadBefore: `${head}const props = { when: visible(), fallback: <p>fallback-marker</p> }
export function Page() {
  return <Hydrate {...props}><Counter label="child" /></Hydrate>
}`,
  fallback_spreadAfter: `${head}export function Page() {
  return <Hydrate {...props}><Counter label="child" /></Hydrate>
}
const props = { when: visible(), fallback: <p>fallback-marker</p> }`,
  fallback_parenSpreadConst: `${head}const props = ({ when: visible(), fallback: <p>fallback-marker</p> })
export function Page() {
  return <Hydrate {...(props)}><Counter label="child" /></Hydrate>
}`,
  fallback_moduleElement: `${head}const fallback = <p>fallback-marker</p>
export function Page() {
  return <Hydrate when={visible()} fallback={fallback}><Counter label="child" /></Hydrate>
}`,
  fallback_moduleElementSplitFalse: `${head}const fallback = <p>fallback-marker</p>
export function Page() {
  return <Hydrate when={visible()} split={false} fallback={fallback}><Counter label="child" /></Hydrate>
}`,
  fallback_computedKey: `${head}export function Page() {
  return <Hydrate {...{ when: visible(), ['fallback']: <p>fallback-marker</p> }}><Counter label="child" /></Hydrate>
}`,
  fallback_quotedKeys: `${head}export function Page() {
  return <Hydrate {...{ 'when': visible(), 'fallback': <p>fallback-marker</p> }}><Counter label="child" /></Hydrate>
}`,
  fallback_spreadSplitFalse: `${head}const props = { when: visible(), fallback: <p>fallback-marker</p> }
export function Page() {
  return <Hydrate split={false} {...props}><Counter label="child" /></Hydrate>
}`,
}

Object.assign(fixtures, fallbackForms, prefetchRows, {
  callbacks: `${head}export function Page() {
  return <Hydrate when={idle()} prefetch={() => { (globalThis as any).__prefetched = true }} onHydrated={() => { (globalThis as any).__hydrated = true }} fallback={<p>fallback-marker</p>}><Counter label="child" /></Hydrate>
}`,
  focusGate: `${head}export function Page() {
  return <Hydrate when={interaction({ events: 'focusin' })}><Counter label="child" /></Hydrate>
}`,
  returns: `${head}const letters = ['a', 'b']
export function Page() {
  return <Hydrate when={load()}><ul onClick={() => { (globalThis as any).__clicked = 'click'; return 'click' }}>{letters.map((letter) => { const upper = letter.toUpperCase(); return <li key={letter}>{upper}</li> })}{(function () { return 'iife' })()}</ul></Hydrate>
}`,
  whenFunction: `${head}export function Page() {
  return (
    <Hydrate
      when={() => {
        ;((globalThis as any).__whenCalls ??= []).push(typeof window)
        return idle()
      }}
    >
      <Counter label="dynamic" />
    </Hydrate>
  )
}`,
  serverFnExported: `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
const call = () => {
  greet({ fetch: (globalThis as any).__recordFetch }).catch(() => {})
}
export const greet = createServerFn().handler(async () => 'greet-handler-marker')
export function Page() {
  return <><button data-label="a" onClick={call}>a</button><Hydrate when={load()}><button data-label="b" onClick={() => greet({ fetch: (globalThis as any).__recordFetch }).catch(() => {})}>b</button></Hydrate></>
}`,
  serverFnPrivate: `import { Hydrate, createServerFn } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
const greet = createServerFn().handler(async () => 'greet-handler-marker')
export function Page() {
  return <Hydrate when={load()}><button data-label="b" onClick={() => greet({ fetch: (globalThis as any).__recordFetch }).catch(() => {})}>b</button></Hydrate>
}`,
  namespaceGated: `import * as Start from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <Start.Hydrate when={interaction()}><Counter label="child" /></Start.Hydrate>
}`,
  // SPEC 2.2: variable indirection is not analysed; the boundary still defers
  // hydration at runtime.
  destructured: `import * as Start from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
const { Hydrate } = Start
export function Page() {
  return <Hydrate when={interaction({ events: 'focusin' })}><Counter label="child" /></Hydrate>
}`,
  updates: updatesPage(''),
  updatesReference: updatesPage(' split={false}'),
  isomorphicServerWrite: isomorphicServerWritePage('react'),
})

const belowTheFold = `h('div', { children: [h('div', { key: 'above', style: { height: '5000px' } }), h(m.Page, { key: 'page' })] })`

const clickEveryCounter = `const counters = () => [...root.querySelectorAll('button[data-label]')].filter((button) => button.dataset.label !== 'switch')
for (const label of counters().map((button) => button.dataset.label)) {
  const button = () => root.querySelector('button[data-label="' + label + '"]')
  await clickUntil(button, () => button().textContent === label + ':1')
}
return counters().map((button) => button.textContent)`

export function reactPageSuite(bundler: StartBundler) {
  describe('React Hydrate pages', () => {
    let app: HydrationApp

    const openApp = closeAfterAll()
    beforeAll(async () => {
      app = await openApp(() =>
        buildHydrationApp({
          bundler,
          fixtures: { ...fixtures, ...hydrateBarrelFixtures('react') },
          files: {
            'src/counter.tsx': counterFile,
            'src/theme.tsx': themeFile,
            ...hydrateBarrelFiles('react'),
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
      expect({
        clicked: page.result,
        recoverableErrors: page.recoverableErrors,
        consoleErrors: page.consoleErrors,
      }).toEqual({
        clicked: labels.map((label) => `${label}:1`),
        recoverableErrors: [],
        consoleErrors: [],
      })
      return page
    }

    describe('boundaries hydrate the HTML the server rendered', () => {
      test('eleven literal boundaries all hydrate and respond independently', async () => {
        await expectChildrenHydrate(
          'eleven',
          Array.from({ length: 11 }, (_, index) => `boundary-${index}`),
        )
      })

      test('inline text keeps its leading and trailing spaces after hydration', async () => {
        const page = await app.hydrate('edgeSpaces', {
          script: `await clickUntil(() => root.querySelector('button'), () => root.querySelector('button').textContent === 'ready:1')
  return root.querySelector('[data-spacing]').textContent`,
        })
        expect(page.result).toBe('A B C')
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })

      test('a shared fallback remains visible in an aside on server and client', async () => {
        const page = await expectChildrenHydrate('sharedFallback', ['child'])
        expect(page.serverHtml).toContain('<aside><b>wait</b></aside>')
        expect(page.html).toContain('<aside><b>wait</b></aside>')
      })

      test('rows.map renders a function declared below its boundary', async () => {
        await expectChildrenHydrate('hoistedRows', ['a-row', 'b-row'])
      })
      test('a nested boundary in split children waits for its own gate', async () => {
        const page = await app.hydrate('nestedGates', {
          script: `const button = (label) => root.querySelector('button[data-label="' + label + '"]')
await clickUntil(() => button('outer'), () => button('outer').textContent === 'outer:1')
for (let i = 0; i < 3; i++) {
  button('inner').click()
  await settled(50)
}
return [button('outer').textContent, button('inner').textContent]`,
        })
        expect(page.serverHtml).toContain('>outer:0<')
        expect(page.serverHtml).toContain('>inner:0<')
        expect(page.result).toEqual(['outer:1', 'inner:0'])
        expect(page.consoleErrors).toEqual([])
        expect(page.recoverableErrors).toEqual([])
      })

      test('a nested boundary and a later sibling', async () => {
        await expectChildrenHydrate('nested', ['outer', 'nested', 'sibling'])
      })

      test('a write in the server implementation of an isomorphic fn in the children', async () => {
        const page = await app.hydrate('isomorphicServerWrite', {
          script: isomorphicServerWriteScript,
        })
        expect(page.serverHtml).toMatch(/<p[^>]*data-value[^>]*>1<\/p>/)
        expect({
          hydrated: page.result,
          recoverableErrors: page.recoverableErrors,
          consoleErrors: page.consoleErrors,
        }).toEqual({
          hydrated: ['child:1', '1'],
          recoverableErrors: [],
          consoleErrors: [],
        })
      })

      test('repeated instances of one boundary each hydrate their own children', async () => {
        const page = await expectChildrenHydrate('repeated', ['a', 'b', 'c'], {
          props: { items: ['a', 'b', 'c'] },
        })
        expect(page.requested).not.toEqual([])
      })

      test.each([
        {
          render: 'h(m.Page, { flag: true, items: ["x"] })',
          labels: ['yes', 'and', 'fnx', 'arrowx'],
        },
        {
          render: 'h(m.Page, { flag: false, items: ["x"] })',
          labels: ['no', 'fnx', 'arrowx'],
        },
        { render: 'h(m.Other, { early: true })', labels: ['early'] },
        { render: 'h(m.Other, { early: false })', labels: ['late'] },
      ])(
        'boundaries in conditionals and callbacks: $render',
        async ({ render, labels }) => {
          await expectChildrenHydrate('conditionals', labels, { render })
        },
      )

      test('switching between boundaries in exclusive branches after hydration', async () => {
        const page = await app.hydrate('switching', {
          script: `const button = (label) => root.querySelector('button[data-label="' + label + '"]')
  await clickUntil(() => button('last'), () => button('last').textContent === 'last:1')
  button('switch').click()
  await waitFor(() => button('no'))
  await clickUntil(() => button('no'), () => button('no').textContent === 'no:1')
  return { yes: Boolean(button('yes')), no: button('no').textContent, last: button('last').textContent }`,
        })
        expect(page.result).toEqual({
          yes: false,
          no: 'no:1',
          last: 'last:1',
        })
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })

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

      test('a boundary rendering the children its component receives', async () => {
        await expectChildrenHydrate('capturedChildren', ['wrapped'])
      })

      test('children reading a let reassigned before the boundary show its latest value', async () => {
        await expectChildrenHydrate('latestLet', ['second'], {
          props: { active: true },
        })
      })
    })

    describe('prefetch', () => {
      test.each([
        { name: 'prefetchDirect', how: 'a direct prefetch prop' },
        { name: 'prefetchSpreadLiteral', how: 'a spread object literal' },
        { name: 'prefetchSpreadConst', how: 'a spread single-use object' },
        {
          name: 'prefetchComputedKey',
          how: 'a spread with a computed key',
          render: 'h(m.App)',
        },
        {
          name: 'prefetchNestedSpread',
          how: 'a nested spread',
          render: 'h(m.App)',
        },
        {
          name: 'prefetchPropsSpread',
          how: 'a spread of the props param',
          render: 'h(m.App)',
        },
        {
          name: 'prefetchMemberSpread',
          how: 'a spread of a member of the props',
          render: 'h(m.App)',
        },
        {
          name: 'prefetchReassigned',
          how: 'a spread of a reassigned object',
          render: 'h(m.Page, { eager: true })',
        },
      ])(
        'a boundary with $how loads its own children before any interaction',
        async ({ name, render }) => {
          const page = await app.hydrate(name, {
            render,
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
          expect({
            result: page.result,
            recoverableErrors: page.recoverableErrors,
            consoleErrors: page.consoleErrors,
          }).toEqual({
            result: { prefetched: true, other: true, child: [] },
            recoverableErrors: [],
            consoleErrors: [],
          })
        },
      )

      // Known bug (runtime; KNOWN-BUGS.md): the other tests click until the
      // counter counts (`clickUntil`).
      test.fails(
        'the first click on a boundary that hydrates on interaction counts',
        async () => {
          const page = await app.hydrate('prefetchNone', {
            script: `root.querySelector('button[data-label="child"]').click()
  await settled()
  return root.querySelector('button[data-label="child"]').textContent`,
          })
          expect(page.result).toBe('child:1')
        },
      )

      test('control: without prefetch, the children load on interaction only', async () => {
        const page = await app.hydrate('prefetchNone', {
          script: `const before = requested().length
  await clickUntil(() => root.querySelector('button[data-label="child"]'), () => root.querySelector('button[data-label="child"]').textContent === 'child:1')
  return { prefetched: before, child: requested().length - before }`,
        })
        expect(page.result).toEqual({
          prefetched: 0,
          child: expect.any(Number),
        })
        expect((page.result as { child: number }).child).toBeGreaterThan(0)
        expect(page.recoverableErrors).toEqual([])
      })

      test('a prefetch function preloads the children and updates the parent state', async () => {
        const page = await app.hydrate('prefetchState', {
          script: `await waitFor(() => root.querySelector('[data-status]').textContent === 'prefetched')
  const prefetched = await waitFor(() => requested().length > 0 && requested()).catch(() => [])
  await clickUntil(() => root.querySelector('button[data-label="child"]'), () => root.querySelector('button[data-label="child"]').textContent === 'child:1')
  return { prefetched: prefetched.length > 0, afterClick: requested().length - prefetched.length }`,
        })
        expect(page.result).toEqual({ prefetched: true, afterClick: 0 })
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })

      test('with split={false}, preload() settles without loading code', async () => {
        const page = await app.hydrate('prefetchState', {
          render: 'h(m.Inline)',
          script: `await waitFor(() => root.querySelector('[data-status]').textContent === 'prefetched')
  return requested()`,
        })
        expect(page.result).toEqual([])
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })
    })

    test('a function when is called on the client only, and its strategy hydrates the children', async () => {
      const page = await app.hydrate('whenFunction', {
        serverScript: 'globalThis.__whenCalls ?? []',
        script: `await clickUntil(() => root.querySelector('button'), () => root.querySelector('button').textContent === 'dynamic:1')
  return globalThis.__whenCalls`,
      })
      expect(page.serverResult).toEqual([])
      expect(page.result).toEqual(expect.arrayContaining(['object']))
      expect(page.result).not.toContain('undefined')
      expect(page.recoverableErrors).toEqual([])
      expect(page.consoleErrors).toEqual([])
    })

    describe('server fns called from split children', () => {
      test.each([
        {
          name: 'serverFnExported',
          labels: ['a', 'b'],
          what: 'an exported server fn also called by the parent',
        },
        {
          name: 'serverFnPrivate',
          labels: ['b'],
          what: 'a private server fn only called by the children',
        },
      ])('$what', async ({ name, labels }) => {
        const page = await app.hydrate(name, {
          beforeHydration: `globalThis.__requests = []
  globalThis.__recordFetch = (url) => {
    globalThis.__requests.push(new URL(String(url), location.href).pathname)
    return Promise.reject(new Error('no server in the page'))
  }`,
          script: `for (const label of ${JSON.stringify(labels)}) {
    const before = globalThis.__requests.length
    await clickUntil(() => root.querySelector('button[data-label="' + label + '"]'), () => globalThis.__requests.length > before)
  }
  return globalThis.__requests`,
        })
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
        const paths = page.result as Array<string>
        expect(paths.length).toBeGreaterThanOrEqual(labels.length)
        for (const path of new Set(paths)) {
          expect(await app.callServerFn(path)).toBe('greet-handler-marker')
        }
      })
    })

    // SPEC J5.3: the boundary mounts below the fold, and the page scrolls to it
    // once idle.
    describe('the fallback of a boundary mounted on the client', () => {
      test.each([
        { name: 'fallback_direct', how: 'a direct fallback' },
        {
          name: 'fallback_directSplitFalse',
          how: 'a direct fallback with split={false}',
        },
        {
          name: 'fallback_directWithOthers',
          how: 'a direct fallback next to prefetch and onHydrated',
        },
        { name: 'fallback_inlineSpread', how: 'an inline spread' },
        {
          name: 'fallback_parenSpread',
          how: 'a parenthesized inline spread',
        },
        {
          name: 'fallback_spreadBefore',
          how: 'a spread used once, declared before the component',
        },
        {
          name: 'fallback_spreadAfter',
          how: 'a spread used once, declared after the component',
        },
        {
          name: 'fallback_parenSpreadConst',
          how: 'a parenthesized spread used once',
        },
        { name: 'fallback_moduleElement', how: 'a module-level element' },
        {
          name: 'fallback_moduleElementSplitFalse',
          how: 'a module-level element with split={false}',
        },
        { name: 'fallback_computedKey', how: 'a computed fallback key' },
        {
          name: 'fallback_quotedKeys',
          how: 'an inline spread with quoted keys',
        },
        {
          name: 'fallback_spreadSplitFalse',
          how: 'a spread used once with split={false}',
        },
      ])('$how shows, then the children', async ({ name }) => {
        const page = await app.hydrate(name, {
          mode: 'mount',
          render: belowTheFold,
          script: `await new Promise((resolve) => requestIdleCallback(resolve))
  root.firstElementChild.lastElementChild.scrollIntoView()
  await waitFor(() => root.querySelector('button'))
  await clickUntil(() => root.querySelector('button'), () => root.querySelector('button').textContent === 'child:1')`,
        })
        const fallbackAt = page.snapshots.findIndex((html) =>
          html.includes('fallback-marker'),
        )
        expect(fallbackAt).toBeGreaterThanOrEqual(0)
        expect(page.snapshots.slice(0, fallbackAt).join()).not.toContain(
          'child:',
        )
        expect(page.html).not.toContain('fallback-marker')
        expect(page.html).toContain('child:1')
        expect(page.consoleErrors).toEqual([])
      })
    })

    describe('what the children and the boundary do once hydrated', () => {
      test('prefetch and onHydrated reach the client boundary', async () => {
        const page = await app.hydrate('callbacks', {
          script: `await waitFor(() => globalThis.__hydrated)
  return { prefetched: globalThis.__prefetched ?? false, hydrated: globalThis.__hydrated }`,
        })
        expect(page.serverHtml).not.toContain('fallback-marker')
        expect(page.result).toEqual({ prefetched: true, hydrated: true })
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })

      test('an interaction strategy with options hydrates on its events only', async () => {
        const page = await app.hydrate('focusGate', {
          script: deferredUntilFocus,
        })
        expect(page.result).toBe('child:0')
        expect(page.html).toContain('child:1')
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })

      test('a click handler with a return statement in the children runs', async () => {
        const page = await app.hydrate('returns', {
          script: `await clickUntil(() => root.querySelector('ul'), () => globalThis.__clicked)
  return globalThis.__clicked`,
        })
        expect(page.serverHtml).toContain('<li>A</li><li>B</li>iife')
        expect(page.result).toBe('click')
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })
    })

    describe('which elements are boundaries', () => {
      // SPEC J5.1, J7.2
      test.each([
        ['a namespace-imported Start.Hydrate', 'namespaceGated'],
        ...barrelRows.map((name) => [
          `a Hydrate the app re-exports (${name})`,
          name,
        ]),
      ])('%s loads its children when it hydrates', async (_, name) => {
        const page = await app.hydrate(name, { script: loadedOnInteraction })
        expect({
          result: page.result,
          recoverableErrors: page.recoverableErrors,
          consoleErrors: page.consoleErrors,
        }).toEqual({
          result: { beforeClick: 0, loadedByClick: true },
          recoverableErrors: [],
          consoleErrors: [],
        })
      })

      test('a barrel resolving to another module in each environment hydrates every boundary the server rendered', async () => {
        await expectChildrenHydrate('barrelPerEnv', ['child', 'after'])
      })

      // SPEC 2.2: not analysed, so the boundary keeps the server's HTML until
      // its strategy fires.
      test.each([
        ['re-exported under another name', 'reexportRenamed'],
        ['destructured from the namespace', 'destructured'],
      ])('a Hydrate %s still defers hydration', async (_, name) => {
        const page = await app.hydrate(name, { script: deferredUntilFocus })
        expect(page.serverHtml).toContain('child:0')
        expect(page.result).toBe('child:0')
        expect(page.recoverableErrors).toEqual([])
        expect(page.consoleErrors).toEqual([])
      })
    })

    // SPEC J5.8, J5.4: `split={false}`, which the compiler leaves in place, is
    // the reference.
    test('split children follow their parent through updates and a reorder, like unsplit ones', async () => {
      const [split, reference] = await Promise.all([
        app.hydrate('updates', { script: updatesScript }),
        app.hydrate('updatesReference', { script: updatesScript }),
      ])
      expect(reference.result).toEqual(updatesExpected)
      for (const page of [split, reference]) {
        expect({
          result: page.result,
          recoverableErrors: page.recoverableErrors,
          consoleErrors: page.consoleErrors,
        }).toEqual({
          result: updatesExpected,
          recoverableErrors: [],
          consoleErrors: [],
        })
      }
      expect(split.requested).not.toEqual([])
    })
  })
}
