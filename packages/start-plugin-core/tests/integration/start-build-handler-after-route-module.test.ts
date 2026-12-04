/**
 * A server fn's lazy handler module runs after its route file, so an import the
 * route file never references runs once, even when the HTTP resolver answers
 * first on a fresh server.
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { routeFiles } from './start-build-route-app'

describe.each(startBundlers)('%s build', (bundler) => {
  test("a server function called over HTTP on a fresh server sees its route file's bare import", async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/polyfill.ts': `;(globalThis as any).__poly = 'MARK_POLY'
export {}
`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import '../polyfill'
export const readPoly = createServerFn().handler(
  async () => 'MARK_HANDLER:' + String((globalThis as any).__poly),
)
export const Route = createFileRoute('/')({
  loader: () => readPoly(),
  component: () => 'MARK_COMPONENT',
})
`,
        'src/client-entry.ts': `export { readPoly } from './routes/index'\n`,
        'src/ssr-entry.ts': callByIdExports,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect(ssr.where('MARK_HANDLER')).toBe('lazy')
    const url = (await client.run(`return entry.readPoly.url`)).result
    const { result } = await ssr.run(
      `${callByIdPrelude}return callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_HANDLER:MARK_POLY')
  })
})
