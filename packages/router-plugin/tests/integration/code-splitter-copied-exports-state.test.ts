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
import {
  contextRoute,
  identity,
  moduleState,
} from './code-splitter-copied-exports-state-cases'
import type { Case } from './code-splitter-copied-exports-state-cases'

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

const filesOf = (c: Case) => ({
  'routes/__root.tsx': rootRoute,
  'routes/index.tsx': `${head}${c.route}`,
  'entry.ts': entryOf(c.reexports),
  ...c.files,
})

const scriptOf = (c: Case) =>
  `const render = (option, props) => entry.render(entry.Route.options[option], props)
const imported = entry
${c.script}`

const sentinelUses: Array<[string, string]> = [
  ['compared by `===`', 'return cb === DEFAULT'],
  [
    'used as a case label',
    'switch (cb) {\n    case DEFAULT:\n      return true\n    default:\n      return false\n  }',
  ],
]

const buildIdentity: Array<Case> = [
  ...identity,
  {
    name: 'a context the route component provides reaches a consumer importing it from the route file',
    ...contextRoute(`createContext('default')`),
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
      script: `return await render('component', { cb: imported.DEFAULT })`,
      expected: '<p>true</p>',
    }),
  ),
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
    script: `imported.register('entry')
const html = await render('component')
return [html, imported.registry.size]`,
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
  return async (c) => (await (await batched.get(c)!()).run(scriptOf(c))).result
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
    return (await app.run(scriptOf(c))).result
  } finally {
    await app.dispose()
  }
}

async function rsbuild(c: Case) {
  const app = await buildWithRsbuild({ files: filesOf(c) })
  return (await app.run(scriptOf(c))).result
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
const result = await (async () => { ${scriptOf(c)} })()
console.log(JSON.stringify(result ?? null))`,
    { cwd: app.root },
  )
  return JSON.parse(stdout.trim().split('\n').at(-1)!)
}

const runners: Array<Runner> = [
  { name: 'vite 8', run: viteBatch([...moduleState, ...buildIdentity]) },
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
  ['identity of exported bindings the chunk imports', buildIdentity],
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
