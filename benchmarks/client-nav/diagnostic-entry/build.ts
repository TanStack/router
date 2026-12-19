import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { setup } from './setup.ts'

const root = import.meta.dirname
const start = resolve(
  root,
  '../../../packages/react-start-client/dist/esm/index.js',
)
const options = resolve(
  root,
  '../../../packages/start-client-core/dist/esm/getStartOptions.js',
)
const fixture = resolve(root, 'fixture.ts')
const defaultEntry = readFileSync(
  resolve(root, '../../../packages/react-start/src/default-entry/client.tsx'),
  'utf8',
)
const entry = resolve(root, 'app.tsx')
for (const name of ['StartClient', 'RouterClient', 'RouterProvider']) {
  const code =
    name === 'StartClient'
      ? defaultEntry.replace(
          'startTransition(() => {',
          'export function run() { startTransition(() => {',
        ) + '\n}'
      : `import { StrictMode, startTransition } from 'react'
       import { hydrateRoot } from 'react-dom/client'
       import { getRouter } from './fixture'
       import { RouterProvider } from '@tanstack/react-router'
       import { RouterClient, hydrate } from '@tanstack/react-router/ssr/client'
       export ${name === 'RouterProvider' ? 'async ' : ''}function run() {
         const router = getRouter()
         ${name === 'RouterProvider' ? 'await hydrate(router); window.$_TSR.h()' : ''}
         startTransition(() => {
           hydrateRoot(document, <StrictMode><${name} router={router} /></StrictMode>)
         })
       }`
  const output = await build({
    root,
    mode: 'production',
    configFile: false,
    logLevel: 'error',
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.TSS_ROUTER_BASEPATH': '"/"',
      'process.env.TSS_SERVER_FN_BASE': '"/_serverFn/"',
    },
    plugins: [
      {
        name: 'react-entry-probe',
        enforce: 'pre',
        resolveId(id, importer) {
          if (id === entry) {
            return id
          }
          if (id === 'react-dom/client' && importer === entry) {
            return resolve(root, 'root.ts')
          }
        },
        load(id) {
          if (id === entry) {
            return code
          }
          // Mirror the client-only branch of the Start compiler's isomorphic transform.
          if (id === options) {
            return 'export const getStartOptions = () => window.__TSS_START_OPTIONS__'
          }
        },
      },
    ],
    resolve: {
      conditions: ['browser', 'production'],
      alias: {
        '#tanstack-router-entry': fixture,
        '#tanstack-start-entry': fixture,
        '#tanstack-start-plugin-adapters': fixture,
        '@tanstack/react-start/client': start,
      },
    },
    oxc: { jsx: { runtime: 'automatic' } },
    build: {
      minify: false,
      write: false,
      target: 'esnext',
      lib: { entry, name: 'Entry', formats: ['iife'] },
    },
  })
  const chunks = (Array.isArray(output) ? output[0] : output).output.filter(
    (c) => c.type === 'chunk',
  )
  assert.equal(chunks.length, 1)
  const bundle = chunks[0].code
  const role = name === 'StartClient' ? 'StartClient.js' : 'RouterClient.js'
  if (name !== 'RouterProvider') {
    assert.ok(
      Object.keys(chunks[0].modules).some((id) => id.endsWith('/' + role)),
    )
  }
  assert.ok(!bundle.includes('AsyncLocalStorage'))
  assert.ok(bundle.includes('19.3.1'))
  writeFileSync(resolve(root, name + '.js'), bundle)
  console.log(name, createHash('sha256').update(bundle).digest('hex'))
  for (const endpoint of ['shell', 'settled']) {
    const scenario = setup(name, endpoint)
    await scenario.before()
    await scenario.run()
    await scenario.after()
    console.log('preflight', name, endpoint, 'ok')
  }
}
