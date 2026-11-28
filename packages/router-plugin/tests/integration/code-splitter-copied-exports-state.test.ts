/**
 * Module state and identity behind exported bindings a split chunk copies or
 * imports, as on main (spec-main-splitting 1.6), in production builds: split
 * options and importers of the route file share one state.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { describe, expect, test } from 'vitest'
import { viteVersions } from '@tanstack/compiler-vite-versions'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { tanstackRouter } from '../../src/vite'
import { batchCases } from '../batch-build'
import { build, buildWithRsbuild, head, rootRoute } from '../build-harness'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const entryOf = (reexports?: string) => `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
export { Route } from './routes/index'
${reexports ? `export { ${reexports} } from './routes/index'` : ''}
export async function render(component: any, props?: any) {
  await component.preload?.()
  return renderToString(createElement(component, props))
}
`

type Case = {
  name: string
  route: string
  files?: Record<string, string>
  /** Exports of the route file the entry re-exports (an importer). */
  reexports?: string
  script: string
  expected: unknown
}

const filesOf = (c: Case) => ({
  'routes/__root.tsx': rootRoute,
  'routes/index.tsx': `${head}${c.route}`,
  'entry.ts': entryOf(c.reexports),
  ...c.files,
})

const fire = `() => {
    ;(globalThis.__fired = (globalThis.__fired ?? 0) + 1)
  }`

const listeners = `const listeners: Array<() => void> = []
export function subscribe(fn: () => void) {
  listeners.push(fn)
}
export function emit() {
  listeners.forEach((fn) => fn())
}
function Page() {
  subscribe(${fire})
  return <p>subscribed</p>
}
function Failed() {
  emit()
  return <p>emitted</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: Failed,
})
`

const thrownClass = `export class NotAllowed extends Error {}
function Page(): never {
  throw new NotAllowed('no')
}
function Failed({ error }: { error: unknown }) {
  return <p>{String(error instanceof NotAllowed)}</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: Failed,
})
`

const renderComponent = `await entry.render(entry.Route.options.component)`
const renderError = `await entry.render(entry.Route.options.errorComponent, { error: new Error('x') })`
const catchComponent = `let caught
try {
  ${renderComponent}
} catch (error) {
  caught = error
}`

const moduleState: Array<Case> = [
  {
    name: 'two split options share the private state their exported accessors close over',
    route: listeners,
    script: `const a = ${renderComponent}
const b = ${renderError}
return [a, b, globalThis.__fired ?? 0]`,
    expected: ['<p>subscribed</p>', '<p>emitted</p>', 1],
  },
  {
    name: 'an importer of the route file and a split option share it',
    route: listeners,
    reexports: 'subscribe',
    script: `entry.subscribe(${fire})
const b = ${renderError}
return [b, globalThis.__fired ?? 0]`,
    expected: ['<p>emitted</p>', 1],
  },
  {
    name: 'two importer-side calls through the route file share it',
    route: listeners,
    reexports: 'subscribe, emit',
    script: `entry.subscribe(${fire})
entry.emit()
return globalThis.__fired ?? 0`,
    expected: 1,
  },
]

const sentinelUses: Array<[string, string]> = [
  ['compared by `===`', 'return cb === DEFAULT'],
  [
    'used as a case label',
    'switch (cb) {\n    case DEFAULT:\n      return true\n    default:\n      return false\n  }',
  ],
]

const identity: Array<Case> = [
  {
    name: 'a thrown exported class is recognised by instanceof in the errorComponent chunk',
    route: thrownClass,
    script: `${catchComponent}
return await entry.render(entry.Route.options.errorComponent, { error: caught })`,
    expected: '<p>true</p>',
  },
  {
    name: 'a thrown exported class is recognised by instanceof in an importer of the route file',
    route: thrownClass,
    reexports: 'NotAllowed',
    script: `${catchComponent}
return caught instanceof entry.NotAllowed`,
    expected: true,
  },
  {
    name: 'a @__PURE__ context the route component provides reaches a consumer importing it from the route file',
    route: `import { createContext } from 'react'
import { Child } from '../child'
export const Ctx = /* @__PURE__ */ createContext('default')
function Page() {
  return (
    <Ctx.Provider value="provided">
      <Child />
    </Ctx.Provider>
  )
}
export const Route = createFileRoute('/')({ component: Page })
`,
    files: {
      'child.tsx': `import { useContext } from 'react'
import { Ctx } from './routes/index'
export function Child() {
  return <b>{useContext(Ctx)}</b>
}
`,
    },
    script: `return ${renderComponent}`,
    expected: '<b>provided</b>',
  },
  {
    name: 'a context the route component provides reaches a consumer importing it from the route file',
    route: `import { createContext } from 'react'
import { Child } from '../child'
export const Ctx = createContext('default')
function Page() {
  return (
    <Ctx.Provider value="provided">
      <Child />
    </Ctx.Provider>
  )
}
export const Route = createFileRoute('/')({ component: Page })
`,
    files: {
      'child.tsx': `import { useContext } from 'react'
import { Ctx } from './routes/index'
export function Child() {
  return <b>{useContext(Ctx)}</b>
}
`,
    },
    script: `return ${renderComponent}`,
    expected: '<b>provided</b>',
  },
  {
    name: 'an exported sentinel an exported function returns compares equal through the route file',
    route: `export const EMPTY: ReadonlyArray<string> = []
export function pick(list: ReadonlyArray<string>) {
  return list.length === 0 ? EMPTY : list
}
function Page() {
  return <p>{String(pick([]) === EMPTY)}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'EMPTY, pick',
    script: `const html = ${renderComponent}
return [html, entry.pick([]) === entry.EMPTY]`,
    expected: ['<p>true</p>', true],
  },
  {
    name: 'an exported constructor function is recognised by instanceof in an importer of the route file',
    route: `export function Point(this: any, x: number) {
  this.x = x
}
export function isPoint(v: unknown) {
  return v instanceof Point
}
function Page() {
  return <p>{String(isPoint(new (Point as any)(1)))}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'Point, isPoint',
    script: `const html = ${renderComponent}
return [html, entry.isPoint(new entry.Point(1))]`,
    expected: ['<p>true</p>', true],
  },
  {
    name: 'an exported function sentinel compares equal through two exports of the route file',
    route: `export const DEFAULT = () => {}
export function isDefault(cb: unknown) {
  return cb === DEFAULT
}
function Page() {
  return <p>{String(isDefault(DEFAULT))}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'DEFAULT, isDefault',
    script: `const html = ${renderComponent}
return [html, entry.isDefault(entry.DEFAULT)]`,
    expected: ['<p>true</p>', true],
  },
  ...sentinelUses.map(
    ([how, body]): Case => ({
      name: `an exported function sentinel ${how} in the split component matches the instance an importer of the route file passes`,
      route: `export const DEFAULT = () => {}
function isDefault(cb: unknown) {
  ${body}
}
function Page({ cb }: { cb: unknown }) {
  return <p>{String(isDefault(cb))}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
      reexports: 'DEFAULT',
      script: `return await entry.render(entry.Route.options.component, { cb: entry.DEFAULT })`,
      expected: '<p>true</p>',
    }),
  ),
  {
    name: "a copied exported function held by an exported object is the importer's instance",
    route: `export function helper() {
  return 1
}
export const config = { helper }
function Page() {
  return <p>{config.helper() + helper()}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'helper, config',
    script: `const html = ${renderComponent}
return [html, entry.config.helper === entry.helper]`,
    expected: ['<p>2</p>', true],
  },
  {
    name: 'an exported registry the split component and an importer fill is one Map',
    route: `export const registry = new Map<string, number>()
export function register(key: string) {
  registry.set(key, 1)
}
function Page() {
  register('page')
  return <p>{registry.size}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'registry, register',
    script: `entry.register('entry')
const html = ${renderComponent}
return [html, entry.registry.size]`,
    expected: ['<p>2</p>', 2],
  },
]

type Runner = { name: string; run: (c: Case) => Promise<unknown> }

// Vite 8: one build of every case
function viteBatch(cases: Array<Case>): Runner['run'] {
  const add = batchCases({
    bundler: 'vite',
    env: 'ssr',
    minify: false,
    prefix: '.copied-exports-',
  })
  const batched = new Map(
    cases.map((c) => [
      c,
      add({
        name: c.name,
        route: `${head}${c.route}`,
        entry: entryOf(c.reexports),
        files: c.files,
      }),
    ]),
  )
  return async (c) => (await (await batched.get(c)!()).run(c.script)).result
}

const bundler = (name: 'rspack' | 'webpack') => async (c: Case) => {
  const app = await build({
    bundler: name,
    env: 'ssr',
    minify: false,
    prefix: '.copied-exports-',
    files: filesOf(c),
  })
  try {
    return (await app.run(c.script)).result
  } finally {
    await app.dispose()
  }
}

async function rsbuild(c: Case) {
  const app = await buildWithRsbuild({ files: filesOf(c) })
  return (await app.run(c.script)).result
}

async function vite7(c: Case) {
  const vite = await viteVersions.find((v) => v.major === 7)!.load()
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: harnessDir,
        prefix: '.copied-exports-vite7-',
        files: filesOf(c),
        packageJson: { type: 'module' },
      }),
    (opened) => opened.dispose(),
  )
  const outDir = path.join(app.root, 'dist')
  await vite.build({
    root: app.root,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
        routesDirectory: path.join(app.root, 'routes'),
        generatedRouteTree: path.join(app.root, 'routeTree.gen.ts'),
        codeSplittingOptions: { addHmr: false },
      }),
    ],
    esbuild: { jsx: 'automatic' },
    build: {
      ssr: 'entry.ts',
      outDir,
      minify: false,
      rollupOptions: { output: { entryFileNames: 'entry.js' } },
    },
  })
  const { stdout } = await runNodeProgram(
    `const entry = await import(${JSON.stringify(path.join(outDir, 'entry.js'))})
const result = await (async () => { ${c.script} })()
console.log(JSON.stringify(result ?? null))`,
    { cwd: app.root },
  )
  return JSON.parse(stdout.trim().split('\n').at(-1)!)
}

const runners: Array<Runner> = [
  { name: 'vite 8', run: viteBatch([...moduleState, ...identity]) },
  { name: 'vite 7', run: vite7 },
  { name: 'rspack', run: bundler('rspack') },
  { name: 'webpack', run: bundler('webpack') },
  { name: 'rsbuild', run: rsbuild },
]

// Every case on Vite 8, the first of each list elsewhere: what a chunk
// shares is the compiler's decision, the same for every host.
for (const [title, cases] of [
  [
    'private module state behind exported functions the chunk imports',
    moduleState,
  ],
  ['identity of exported bindings the chunk imports', identity],
] as const) {
  describe(title, () => {
    for (const { name, run } of runners) {
      describe(name, () => {
        for (const c of name === 'vite 8' ? cases : cases.slice(0, 1)) {
          test(c.name, async () => {
            expect(await run(c)).toEqual(c.expected)
          })
        }
      })
    }
  })
}
