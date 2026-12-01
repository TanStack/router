/**
 * Import protection and `'use client'` components a server component
 * renders, in an Rsbuild production build with RSC (SPEC J6.1, J6.3): SSR
 * judges a denied one by itself (J6.7), reported as its own violation.
 */
import { describe, expect, test } from 'vitest'
import {
  expectCompClicks,
  markedApp,
  packageWidgetApp,
  recorder,
  summary,
} from './rsc-use-client-app'
import { openRscPage, startRscRsbuildPreviewServer } from './rsc-serial'

describe('Rsbuild build with RSC', () => {
  test('a client-only-marked component a server component renders works (mock), the component reported', async () => {
    const { violations, start } = recorder('mock')
    const server = await startRscRsbuildPreviewServer({
      start,
      files: markedApp,
    })
    expect(server.errors).toEqual([])
    await expectCompClicks(await openRscPage(server, '/c'))
    expect(summary(violations)).toEqual([
      'ssr marker Comp.tsx -> src/c/Comp.tsx',
    ])
  })

  test('a client-only-marked component a server component renders fails the build where SSR renders it (error)', async () => {
    const { violations, start } = recorder('error')
    const built = await startRscRsbuildPreviewServer({
      start,
      files: markedApp,
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(built).toBeInstanceOf(AggregateError)
    expect(summary(violations)).toEqual([
      'ssr marker Comp.tsx -> src/c/Comp.tsx',
    ])
  })

  // The widget reaches the client through the RSC client reference alone; the
  // compiler does not read its import: the marked module is its own violation
  test("a package 'use client' widget a server component renders, using a server-only module, fails the build at the marked module (error)", async () => {
    const { violations, start } = recorder('error')
    const built = await startRscRsbuildPreviewServer({
      start,
      files: packageWidgetApp,
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(built).toBeInstanceOf(AggregateError)
    expect(summary(violations)).toEqual([
      'client marker secret.js -> node_modules/audit-lib/secret.js',
    ])
  })
})
