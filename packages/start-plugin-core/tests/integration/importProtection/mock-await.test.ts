/**
 * Awaiting a denied import's mock in a real build settles: `await`, a promise
 * chain and an async return each get a safe mock (a self-resolving mock would
 * loop forever).
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { secretServerModule } from './hosts'

const script = `${describeValuePrelude}
const logged = []
console.error = (...args) => logged.push(String(args[0]?.message ?? args[0]))
const mock = entry.read()
const awaited = await mock
const before = logged.length
awaited.deep.used()
const reportedAfterAwait = logged.length > before
const resolved = await Promise.resolve(mock)
const returned = await (async () => mock)()
let received
const chained = await mock.member().then((value) => {
  received = describeValue(value, 'MARK_SECRET')
  return 'chain result'
})
const caught = await mock.catch(() => 'not called')
let finallyRan = false
await mock.finally(() => {
  finallyRan = true
})
return {
  awaited: describeValue(awaited, 'MARK_SECRET'),
  resolved: describeValue(resolved, 'MARK_SECRET'),
  returned: describeValue(returned, 'MARK_SECRET'),
  received,
  chained,
  caught: describeValue(caught, 'MARK_SECRET'),
  finallyRan,
  reportedAfterAwait,
}`

const safe = 'a safe mock'

describe.each(startBundlers)('%s build, an awaited mock', (bundler) => {
  test.each([
    {
      env: 'client',
      file: 'src/secret.server.ts',
      importedAs: './secret.server',
    },
    { env: 'ssr', file: 'src/secret.client.ts', importedAs: './secret.client' },
  ] as const)(
    '$env: settles to a mock, and a use of it is still reported',
    async ({ env, file, importedAs }) => {
      const built = await buildStart({
        bundler,
        files: {
          [file]: secretServerModule,
          'src/entry.ts': `import { secret } from '${importedAs}'
export const read = () => secret
`,
          'src/other.ts': `export const read = () => 'other'\n`,
        },
        entry:
          env === 'client'
            ? 'src/entry.ts'
            : { client: 'src/other.ts', ssr: 'src/entry.ts' },
        start: { importProtection: { behavior: 'mock' } },
      })
      expect((await built[env].run(script)).result).toEqual({
        awaited: safe,
        resolved: safe,
        returned: safe,
        received: safe,
        chained: 'chain result',
        caught: safe,
        finallyRan: true,
        reportedAfterAwait: true,
      })
    },
  )
})

// A denied module exporting `then`: `import()` resolves with its namespace, a
// thenable, so the mock's `then` export settles it (a real non-function `then`
// does; a mock function that never resolves would hang the caller).
describe.each(startBundlers)(
  '%s build, an import() of a denied module exporting then',
  (bundler) => {
    test('settles to a safe mock', async () => {
      const built = await buildStart({
        bundler,
        files: {
          'src/x.server.ts': `export function then(resolve: (value: string) => void) {
  resolve('MARK_SECRET')
}
export const secret = 'MARK_SECRET'
`,
          'src/entry.ts': `export const load = () => import('./x.server')\n`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
      })
      const { result } = await built.client.run(`${describeValuePrelude}
return await Promise.race([
  entry.load().then((value) => describeValue(value, 'MARK_SECRET')),
  new Promise((resolve) => setTimeout(() => resolve('pending'), 2000)),
])`)
      expect(result).toBe(safe)
    })

    test('its then imported by name is a mock: constructed, and a member called', async () => {
      const built = await buildStart({
        bundler,
        files: {
          'src/x.server.ts': `export function then(resolve: (value: string) => void) {
  resolve('MARK_SECRET')
}
`,
          'src/entry.ts': `import { then as helper } from './x.server'
export const made = () => new (helper as any)()
export const child = () => (helper as any).child()
`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
      })
      const { result } = await built.client.run(`${describeValuePrelude}
return [entry.made(), entry.child()].map((value) => describeValue(value, 'MARK_SECRET'))`)
      expect(result).toEqual([safe, safe])
    })
  },
)
