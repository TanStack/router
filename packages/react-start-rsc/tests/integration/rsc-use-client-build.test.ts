/**
 * Import protection and `'use client'` components a server component
 * renders, in a Vite build with RSC (SPEC J6.1, J6.3): SSR judges a denied
 * one by itself (J6.7), reported as its own violation in `ssr`.
 */
import { describe, expect, test } from 'vitest'
import {
  clientFileApp,
  expectCompClicks,
  markedApp,
  npmClientOnlyApp,
  recorder,
  summary,
} from './rsc-use-client-app'
import { openRscPage, startRscPreviewServer } from './rsc-serial'

describe('Vite build with RSC', () => {
  test.for([
    ['client-only-marked', markedApp, 'ssr marker Comp.tsx -> src/c/Comp.tsx'],
    [
      '.client',
      clientFileApp,
      'ssr file Comp.client.tsx -> src/c/Comp.client.tsx',
    ],
  ] as const)(
    'a %s component a server component renders works (mock), the component reported',
    async ([_, files, reported]) => {
      const { violations, start } = recorder('mock')
      const server = await startRscPreviewServer({ start, files })
      await expectCompClicks(await openRscPage(server, '/c'))
      expect(summary(violations)).toEqual([reported])
    },
  )

  test("a 'use client' component importing React's client-only package builds and works", async () => {
    const { start } = recorder('error')
    const server = await startRscPreviewServer({
      start,
      files: npmClientOnlyApp,
    })
    await expectCompClicks(await openRscPage(server, '/c'))
  })

  // its SSR importer is plugin-rsc's client-reference module
  test('a client-only-marked component a server component renders fails the build where SSR renders it (error)', async () => {
    const { violations, start } = recorder('error')
    const built = await startRscPreviewServer({
      start,
      files: markedApp,
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(built).toBeInstanceOf(Error)
    expect(summary(violations)).toEqual([
      'ssr marker Comp.tsx -> src/c/Comp.tsx',
    ])
  })
})
