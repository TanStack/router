/** SPEC G5, §8: malformed server fn input is a client compile error at the offending line. */
import { beforeAll, test } from 'vitest'
import { closeAfterAll } from './file-end'
import {
  compileError,
  createStartHost,
  expectCompileError,
} from './regression-helpers'
import type { StartHost } from './start-host'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)

// a spread handler argument (TS2556): the compiler cannot tell the handler
test('a server fn whose handler arguments are spread is rejected at the call', async () => {
  const source = `import { createServerFn } from '@tanstack/react-start'
const args: Array<() => unknown> = []
export const fn = createServerFn().handler(...args)`
  expectCompileError(
    await compileError(await host.case({ 'module.tsx': source })),
    { source, at: '...args' },
  )
})
