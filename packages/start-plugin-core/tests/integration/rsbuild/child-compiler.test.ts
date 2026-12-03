// Modules of an Rspack child compiler of the client (a worker plugin) compile
// as client modules: server fns become client calls (SPEC J4.1).
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import {
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
} from '../../build-harness'
import { buildStart } from '../../build-start'
import { workerPlugin } from './worker-plugin'
import type { StartBuild } from '../../build-harness'

const files = {
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { secret } from './db.server'
export const readSecret = createServerFn().handler(() => 'MARK_HANDLER:' + secret())
`,
  'src/db.server.ts': `export const secret = () => 'MARK_DB_SECRET'
`,
  'src/worker.ts': `import { readSecret } from './fns'
self.onmessage = () => {
  self.postMessage(readSecret.url)
}
`,
  'src/entry.ts': `export const ready = true
`,
  'src/ssr-entry.ts': callByIdExports,
}

describe('Rsbuild build: modules of a child compiler of the client', () => {
  let build: StartBuild
  const openBuild = closeAfterAll()
  beforeAll(async () => {
    build = await openBuild(() =>
      buildStartShared({
        bundler: 'rsbuild',
        files,
        entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        rsbuildConfig: {
          environments: {
            client: { tools: { rspack: { plugins: [workerPlugin] } } },
          },
        },
      }),
    )
  }, 60_000)

  const workerUrl = (built: StartBuild) =>
    built.client.run(`const worker = new Worker('/worker.js')
return await new Promise((resolve, reject) => {
  worker.onmessage = (event) => resolve(event.data)
  worker.onerror = (event) => reject(new Error(event.message))
  worker.postMessage(null)
})`)

  const workerCode = () =>
    fs.readFileSync(path.join(build.client.outDir, 'worker.js'), 'utf8')

  test('a server function in a worker is its client call: no handler, no server module', () => {
    const code = workerCode()
    expect(code).not.toContain('MARK_HANDLER')
    expect(code).not.toContain('MARK_DB_SECRET')
  })

  test('the worker calls the server function, which runs on the server', async () => {
    const url = (await workerUrl(build)).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_HANDLER:MARK_DB_SECRET')
  })

  test('with a custom generateFunctionId, the worker calls the server function by its custom id', async () => {
    const built = await buildStart({
      bundler: 'rsbuild',
      files,
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
      rsbuildConfig: {
        environments: {
          client: { tools: { rspack: { plugins: [workerPlugin] } } },
        },
      },
      start: { serverFns: { generateFunctionId: () => 'worker-fn' } },
    })
    const url = (await workerUrl(built)).result as string
    const { result } = await built.ssr.run(
      `${callByIdPrelude}return await callById('worker-fn')`,
    )
    expect({ url: url.endsWith('/worker-fn'), result }).toEqual({
      url: true,
      result: 'MARK_HANDLER:MARK_DB_SECRET',
    })
  })
})
