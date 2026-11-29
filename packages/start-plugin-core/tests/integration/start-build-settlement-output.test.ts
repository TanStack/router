/**
 * `vite build --watch` of a Start app whose client rebuild fails in the output
 * phase (another plugin's `generateBundle` or `writeBundle`): the document the
 * server renders names the client files on disk, and the next good build
 * publishes the new pair.
 */
import { describe, expect, test } from 'vitest'
import {
  bytesOf,
  clientOnly,
  expectRecovered,
  failedRebuild,
  scripts,
} from './start-build-settlement-app'

describe('vite build --watch: a client rebuild that fails', () => {
  test("another plugin's generateBundle fails: the document names no client file", async () => {
    const { during, after, build } = await failedRebuild(
      { 'src/client-only.ts': clientOnly('MARK_EDIT') },
      'generateBundle',
    )
    const { status, rendered, named } = during.served
    expect({ status, rendered, named }).toEqual({
      status: 200,
      rendered: true,
      named: {},
    })
    expectRecovered(after, build)
  })

  test("emptyOutDir: false, another plugin's generateBundle fails: the document names the last client files, on disk", async () => {
    const { first, during, after, build } = await failedRebuild(
      { 'src/client-only.ts': clientOnly('MARK_EDIT') },
      'generateBundle',
      {
        viteConfig: {
          environments: { client: { build: { emptyOutDir: false } } },
        },
      },
    )
    const { status, rendered, named } = during.served
    expect({ status, rendered, named }).toEqual({
      status: 200,
      rendered: true,
      named: first.named,
    })
    expectRecovered(after, build)
  })

  test("another plugin's writeBundle fails: the document names the new client files, on disk", async () => {
    const { during, after, build } = await failedRebuild(
      { 'src/client-only.ts': clientOnly('MARK_EDIT') },
      'writeBundle',
    )
    const { served } = during
    expect([served.status, served.rendered]).toEqual([200, true])
    expect(scripts(served).count).toBeGreaterThan(0)
    expect(scripts(served).missing).toEqual([])
    expect(bytesOf(served).some((code) => code?.includes('MARK_EDIT'))).toBe(
      true,
    )
    expectRecovered(after, build)
  })
})
