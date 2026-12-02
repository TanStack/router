/** SPEC J4.12, G5: a builder the compiler cannot follow fails the client module in development too, at the use. */
import { beforeAll, test } from 'vitest'
import { closeAfterAll } from './file-end'
import { compileError, createStartHost } from './regression-helpers'
import { expectCompileError } from './diagnostics'
import type { StartHost } from './start-host'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)

// the join keeps a server fn builder, whose handler must not ship
test('a join of isomorphic fns of which one returns a builder fails the client module at the join', async () => {
  const source = `import { createIsomorphicFn, createServerFn } from '@tanstack/react-start'
const flag = Math.random() > 0.5
const pick = flag
  ? createIsomorphicFn().client(() => createServerFn({ method: 'POST' }))
  : createIsomorphicFn().client(() => undefined)
export const leak = pick().handler(async () => 'secret')`
  const startCase = await host.case({ 'module.tsx': source })
  expectCompileError(await compileError(startCase), {
    source,
    at: 'createIsomorphicFn().client(() => createServerFn',
    column: true,
  })
})

// SPEC J4.5: the first declaration with a value is the name's value (a parameter has none)
test.each([
  {
    redeclares: 'a function',
    head: 'export function a() {\n  function fn() {}\n  var fn',
    at: 'createServerFn()\n',
  },
  {
    redeclares: 'a parameter',
    head: 'export function a(fn) {\n  var fn',
    at: 'fn.handler',
  },
])(
  'a builder in a var redeclaring $redeclares fails the client module',
  async ({ head, at }) => {
    const source = `import { createServerFn } from '@tanstack/react-start'
${head} = createServerFn()
  return fn.handler(async () => 'MARK_SECRET')
}
`
    const startCase = await host.case({ 'module.js': source })
    expectCompileError(await compileError(startCase, 'client', 'module.js'), {
      source,
      at,
      column: true,
    })
  },
)
