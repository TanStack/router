/**
 * `vite build --watch` of a Start app whose client rebuild fails in its build
 * phase: the server keeps the previous client build, still on disk, and answers
 * its call. Output-phase failures: `start-build-settlement-output.test.ts`.
 */
import { describe, expect, test } from 'vitest'
import {
  expectRecovered,
  failedRebuild,
  unresolvedImport,
} from './start-build-settlement-app'

describe('vite build --watch: a client rebuild that fails', () => {
  test('a failed transform: the document names the previous client files, and the previous call answers', async () => {
    const { first, during, after, build } = await failedRebuild(
      unresolvedImport,
      null,
    )
    expect(during).toEqual({ served: first, serverBuilds: 0 })
    expectRecovered(after, build)
  })
})
