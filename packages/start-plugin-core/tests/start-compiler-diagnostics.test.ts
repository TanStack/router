/**
 * Malformed server fn input is rejected clearly (SPEC G5, §8): the dev
 * server's client environment refuses the module with a compile error at the
 * offending line. Prose, frame layout and context length are free (§5.7).
 */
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

// A spread handler argument is a type error (TS2556): the compiler cannot
// tell which function is the handler, and has to say so.
test('a server fn whose handler arguments are spread is rejected at the call', async () => {
  const source = `import { createServerFn } from '@tanstack/react-start'
const args: Array<() => unknown> = []
export const fn = createServerFn().handler(...args)`
  expectCompileError(
    await compileError(await host.case({ 'module.tsx': source })),
    { source, at: '...args' },
  )
})
