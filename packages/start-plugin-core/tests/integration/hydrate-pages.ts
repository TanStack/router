/**
 * Real hydration of `<Hydrate>` pages: an app built with Start's Vite or
 * Rsbuild plugin in development mode renders each fixture on the server, and a
 * real page hydrates that HTML with the client build, recording recoverable
 * errors and `console.error`.
 */
import solid from 'vite-plugin-solid'
import { pluginBabel } from '@rsbuild/plugin-babel'
import { pluginSolid } from '@rsbuild/plugin-solid'
import {
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
} from '../build-harness'
import { settledSource } from '../settled-source'
import type { StartBuild, StartBundler } from '../build-harness'
import type { RsbuildConfig } from '@rsbuild/core'

export type PageFramework = 'react' | 'solid'

const waitForSource = `async (condition, timeout = 5000) => {
  const start = performance.now()
  while (performance.now() - start < timeout) {
    const value = await condition()
    if (value) {
      return value
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out waiting for ' + condition + ': ' + document.body.innerHTML)
}`

/**
 * After a click a deferred boundary took in, waits for the page to settle
 * before clicking again: a click repeated while the code loads would be
 * replayed with the first.
 */
const clickUntilSource = `async (element, done, timeout = 10000) => {
  const start = performance.now()
  const left = () => Math.max(timeout - (performance.now() - start), 1)
  const state = () => performance.getEntriesByType('resource').length + ':' + document.body.innerHTML
  while (performance.now() - start < timeout) {
    const before = state()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window })
    if (!element().dispatchEvent(click)) {
      await waitFor(async () => (await done()) || state() !== before, left())
    }
    await settled(50)
    const value = await done()
    if (value) {
      return value
    }
  }
  throw new Error('timed out clicking until ' + done + ': ' + document.body.innerHTML)
}`

export interface Hydrated {
  serverHtml: string
  serverResult: unknown
  html: string
  snapshots: Array<string>
  /**
   * Always empty for Solid: a Solid mismatch throws or logs to `console.error`.
   */
  recoverableErrors: Array<string>
  consoleErrors: Array<string>
  requested: Array<string>
  result: unknown
}

export interface HydrateOptions {
  /** An expression with `m` (the fixture), `h` and `props` in scope; default `h(m.Page, props)`. */
  render?: string
  props?: Record<string, unknown>
  /** A page function body with `root`, `settled`, `waitFor`, `clickUntil` and `requested` in scope. */
  script?: string
  beforeHydration?: string
  serverScript?: string
  /**
   * `mount`: no server render, as a boundary that first appears after a
   * client-side navigation.
   */
  mode?: 'hydrate' | 'mount'
}

export interface HydrationApp {
  build: StartBuild
  hydrate: (name: string, options?: HydrateOptions) => Promise<Hydrated>
  callServerFn: (url: string, data?: unknown) => Promise<unknown>
  close: () => Promise<void>
}

/**
 * SPEC J5.8: changes the page's state around the boundaries' hydration and
 * returns the children's texts and picks at each step (`updatesExpected`).
 */
export const updatesScript = `const texts = () => [...root.querySelectorAll('button[data-item]')].map((button) => button.textContent)
const picked = () => root.querySelector('output').textContent
const press = async (label) => {
  root.querySelector('button[data-label="' + label + '"]').click()
  await settled(50)
}
const picks = []
// Clicks the child until the page shows a new pick (the first click may only
// hydrate the boundary).
const pick = async (name) => {
  const before = picked()
  await clickUntil(() => root.querySelector('button[data-item="' + name + '"]'), () => picked() !== before)
  picks.push(picked())
}
await press('inc')
await press('theme')
const beforeGate = texts()
await pick('a')
const opened = texts()
await press('inc')
const updated = texts()
await pick('a')
await press('reverse')
await press('inc')
const reordered = texts()
await pick('b')
await pick('a')
return { beforeGate, opened, updated, reordered, final: texts(), picks }`

export const updatesExpected = {
  beforeGate: ['a|0|light|r0', 'b|0|light|r0'],
  opened: ['a|1|dark|r1', 'b|0|light|r0'],
  updated: ['a|2|dark|r2', 'b|0|light|r0'],
  reordered: ['b|0|light|r0', 'a|3|dark|r3'],
  final: ['b|3|dark|r3', 'a|3|dark|r3'],
  picks: ['a:1:dark', 'a:2:dark', 'b:3:dark', 'a:3:dark'],
}

/** A prefetch still loading is not in the resource timeline yet. */
export const prefetchScript = `const button = (label) => root.querySelector('button[data-label="' + label + '"]')
const prefetched = await waitFor(() => requested().length > 0 && requested()).catch(() => [])
const click = async (label) => {
  const before = requested().length
  await clickUntil(() => button(label), () => button(label).textContent === label + ':1')
  return requested().slice(before)
}
const other = await click('other')
const child = await click('child')
return { prefetched: prefetched.length > 0, other: other.length > 0, child }`

export const loadedOnInteraction = `const beforeClick = requested().length
const button = () => root.querySelector('button[data-label="child"]')
await clickUntil(button, () => button().textContent === 'child:1')
return { beforeClick, loadedByClick: requested().length > beforeClick }`

export const deferredUntilFocus = `const button = () => root.querySelector('button[data-label="child"]')
button().click()
await settled()
const beforeFocus = button().textContent
button().focus()
await clickUntil(button, () => button().textContent === 'child:1')
return beforeFocus`

/** `idle()`: Solid's `load()` with split children mismatches. */
export function isomorphicServerWritePage(framework: PageFramework): string {
  return `import { Hydrate, createIsomorphicFn } from '@tanstack/${framework}-start'
import { idle } from '@tanstack/${framework}-start/hydration'
import { Counter } from '../counter'
export function Page() {
  let n = 0
  return <Hydrate when={idle()}><p data-value>{createIsomorphicFn().server(() => ++n).client(() => 1)()}</p><Counter label="child" /></Hydrate>
}`
}

export const isomorphicServerWriteScript = `const button = () => root.querySelector('button[data-label="child"]')
await clickUntil(button, () => button().textContent === 'child:1')
return [button().textContent, root.querySelector('[data-value]').textContent]`

export function hydrateBarrelFiles(
  framework: PageFramework,
): Record<string, string> {
  const start = `@tanstack/${framework}-start`
  return {
    'src/ui/index.ts': `export { Hydrate } from '${start}'\nexport const tone = 'ui'\n`,
    'src/ui/imported.ts': `import { Hydrate } from '${start}'\nexport { Hydrate }\n`,
    'src/ui/star.ts': `export * from './imported'\nexport const other = 'other'\n`,
    'src/ui/chain.ts': `export { Hydrate } from './index'\n`,
    'src/ui/client.ts': `export { Hydrate } from './chain'\n`,
    'src/ui/server.ts': `export * from './imported'\n`,
    'src/ui/renamed.ts': `export { Hydrate as Defer } from '${start}'\n`,
    'package.json': JSON.stringify({
      name: 'app',
      private: true,
      type: 'module',
      imports: {
        '#ui': { browser: './src/ui/client.ts', default: './src/ui/server.ts' },
      },
    }),
  }
}

export function hydrateBarrelFixtures(
  framework: PageFramework,
): Record<string, string> {
  const page = (imports: string, tag: string, when = 'interaction()') =>
    `${imports}
import { interaction } from '@tanstack/${framework}-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <${tag} when={${when}}><Counter label="child" /></${tag}>
}`
  const focus = `interaction({ events: 'focusin' })`
  return {
    barrelNamed: page(`import { Hydrate } from '../ui'`, 'Hydrate'),
    barrelImported: page(`import { Hydrate } from '../ui/imported'`, 'Hydrate'),
    barrelStar: page(`import { Hydrate } from '../ui/star'`, 'Hydrate'),
    barrelChain: page(`import { Hydrate } from '../ui/chain'`, 'Hydrate'),
    barrelNamespace: page(`import * as UI from '../ui'`, 'UI.Hydrate'),
    barrelRenamedImport: page(
      `import { Hydrate as Lazy } from '../ui'`,
      'Lazy',
    ),
    barrelPerEnv: `import { Hydrate } from '#ui'
import { Hydrate as Direct } from '@tanstack/${framework}-start'
import { interaction } from '@tanstack/${framework}-start/hydration'
import { Counter } from '../counter'
export function Page() {
  return <div><Hydrate when={interaction()}><Counter label="child" /></Hydrate><Direct when={interaction()}><Counter label="after" /></Direct></div>
}`,
    reexportRenamed: page(
      `import { Defer } from '../ui/renamed'`,
      'Defer',
      focus,
    ),
  }
}

export const barrelRows = [
  'barrelNamed',
  'barrelImported',
  'barrelStar',
  'barrelChain',
  'barrelNamespace',
  'barrelRenamedImport',
  'barrelPerEnv',
]

const exportName = (name: string) => `f_${name.replace(/\W/g, '_')}`

export const solidAppConfig = {
  viteConfig: { plugins: [solid({ ssr: true })] },
  rsbuildConfig: {
    plugins: [pluginBabel({ include: /\.(?:jsx|tsx)$/ })],
    environments: {
      client: {
        plugins: [
          pluginSolid({
            solidPresetOptions: { generate: 'dom', hydratable: true },
          }),
        ],
      },
      ssr: {
        plugins: [
          pluginSolid({
            solidPresetOptions: { generate: 'ssr', hydratable: true },
          }),
        ],
      },
    },
    resolve: { conditionNames: ['solid', '...'] },
  } satisfies RsbuildConfig,
}

function pageEntries(framework: PageFramework, fixtureExports: string) {
  if (framework === 'solid') {
    return {
      'client-entry.ts': `${fixtureExports}
export { createComponent as h, hydrate, render } from 'solid-js/web'
`,
      'ssr-entry.ts': `${fixtureExports}
export { createComponent as h, generateHydrationScript, renderToString } from 'solid-js/web'
`,
    }
  }
  return {
    'client-entry.ts': `${fixtureExports}
export { createElement as h } from 'react'
export { createRoot, hydrateRoot } from 'react-dom/client'
`,
    'ssr-entry.ts': `${fixtureExports}
export { createElement as h } from 'react'
export { renderToString } from 'react-dom/server'
${callByIdExports}`,
  }
}

export async function buildHydrationApp(options: {
  fixtures: Record<string, string>
  files?: Record<string, string>
  framework?: PageFramework
  bundler?: StartBundler
}): Promise<HydrationApp> {
  const { framework = 'react', bundler = 'vite' } = options
  const names = Object.keys(options.fixtures)
  const fixtureExports = names
    .map(
      (name) => `export * as ${exportName(name)} from './src/fixtures/${name}'`,
    )
    .join('\n')
  const build = await buildStartShared({
    bundler,
    framework,
    mode: 'development',
    ...(framework === 'solid' && solidAppConfig),
    files: {
      ...options.files,
      ...Object.fromEntries(
        names.map((name) => [
          `src/fixtures/${name}.tsx`,
          options.fixtures[name]!,
        ]),
      ),
      ...pageEntries(framework, fixtureExports),
    },
    entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
  })
  const make = (name: string, hydrateOptions: HydrateOptions) => `() => {
  const m = entry.${exportName(name)}
  const h = (type, props) => entry.h(type, props ?? {})
  const props = ${JSON.stringify(hydrateOptions.props ?? {})}
  return ${hydrateOptions.render ?? 'h(m.Page, props)'}
}`
  const renderServer = async (
    name: string,
    hydrateOptions: HydrateOptions = {},
  ) => {
    const { result } = await build.ssr.run(
      framework === 'solid'
        ? `const html = entry.renderToString(${make(name, hydrateOptions)})
return { html, result: ${hydrateOptions.serverScript ?? 'null'}, hydrationScript: entry.generateHydrationScript() }`
        : `const html = entry.renderToString((${make(name, hydrateOptions)})())
return { html, result: ${hydrateOptions.serverScript ?? 'null'} }`,
    )
    return result as { html: string; result: unknown; hydrationScript?: string }
  }
  const start =
    framework === 'solid'
      ? {
          mount: (element: string) => `entry.render(${element}, root)`,
          hydrate: (element: string) => `entry.hydrate(${element}, root)`,
        }
      : {
          mount: (element: string) =>
            `entry.createRoot(root).render(${element}())`,
          hydrate: (element: string) => `entry.hydrateRoot(root, ${element}(), {
    onRecoverableError: (error) => {
      recoverableErrors.push(error instanceof Error ? error.message : String(error))
    },
  })`,
        }
  const hydrate = async (name: string, hydrateOptions: HydrateOptions = {}) => {
    const mount = hydrateOptions.mode === 'mount'
    const server: { html: string; result: unknown; hydrationScript?: string } =
      mount
        ? { html: '', result: null }
        : await renderServer(name, hydrateOptions)
    const { result } = await build.client.run(`
${settledSource}
const waitFor = ${waitForSource}
const clickUntil = ${clickUntilSource}
const root = document.getElementById('root')
// What Solid's server puts in the document head (it records the events of
// the page until it hydrates).
const hydrationScript = ${JSON.stringify(server.hydrationScript ?? '')}
for (const script of new DOMParser().parseFromString(hydrationScript, 'text/html').querySelectorAll('script')) {
  const running = document.createElement('script')
  running.textContent = script.textContent
  document.head.append(running)
}
root.innerHTML = ${JSON.stringify(server.html)}
const snapshots = [root.innerHTML]
new MutationObserver(() => {
  if (snapshots.at(-1) !== root.innerHTML) {
    snapshots.push(root.innerHTML)
  }
}).observe(root, { subtree: true, childList: true, attributes: true, characterData: true })
const consoleErrors = []
const consoleError = console.error
console.error = (...args) => {
  consoleErrors.push(args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' '))
  consoleError(...args)
}
const scripts = () => performance.getEntriesByType('resource').filter((entry) => entry.initiatorType === 'script' || /\\.m?js(\\?|$)/.test(entry.name)).map((entry) => new URL(entry.name).pathname)
const before = new Set(scripts())
const requested = () => scripts().filter((name) => !before.has(name))
await (async () => { ${hydrateOptions.beforeHydration ?? ''} })()
const recoverableErrors = []
const element = ${make(name, hydrateOptions)}
if (${mount}) {
  ${start.mount('element')}
} else {
  ${start.hydrate('element')}
}
await settled()
const result = await (async () => { ${hydrateOptions.script ?? ''} })()
await settled()
return { html: root.innerHTML, snapshots, recoverableErrors, consoleErrors, requested: requested(), result }
`)
    return {
      serverHtml: server.html,
      serverResult: server.result,
      ...(result as Omit<Hydrated, 'serverHtml' | 'serverResult'>),
    }
  }
  const callServerFn = async (url: string, data?: unknown) => {
    const { result } = await build.ssr.run(`${callByIdPrelude}
const id = decodeURIComponent(serverFnId(${JSON.stringify(url)}))
try {
  return await callById(id, ${JSON.stringify(data ?? null)})
} catch (error) {
  return error instanceof Error ? error.message : String(error)
}`)
    return result
  }
  return { build, hydrate, callServerFn, close: build.close }
}
