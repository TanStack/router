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
