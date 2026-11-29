/**
 * Rsbuild dev with RSC on the persistent cache: an exempt server component's
 * import of a denied `'use client'` file makes its SSR module real (SPEC
 * J6.7) on a cold start and on a restart alike, and nothing is reported.
 */
import { describe, expect, test } from 'vitest'
import { recorder, summary } from './rsc-environments-app'
import { startRscRsbuildDevServer } from './rsc-serial'
import { clientBoxApp } from './rsc-use-client-app'

async function boxes(url: string): Promise<Array<string>> {
  const html = await (await fetch(new URL('/uc', url))).text()
  return [...html.matchAll(/data-testid="client-box">([^<]*)</g)].map(
    (m) => m[1]!,
  )
}

describe('Rsbuild dev with RSC on the persistent cache, an exempt server component alone imports a denied client component', () => {
  test.for(['mock', 'error'] as const)(
    'behavior %s: the box renders on a cold start and after a restart, nothing is reported',
    async (behavior) => {
      const { violations, start } = recorder(behavior)
      const cold = await startRscRsbuildDevServer({
        browser: true,
        start: {
          importProtection: {
            ...start.importProtection,
            exclude: ['**/ucServer.tsx'],
          },
        },
        config: { performance: { buildCache: true } },
        files: clientBoxApp(false),
      })
      expect(await boxes(cold.url!)).toEqual(['client-only label'])
      expect(summary(violations)).toEqual([])
      await cold.stop()
      const warm = await cold.restart()
      expect(await boxes(warm.url!)).toEqual(['client-only label'])
      expect(summary(violations)).toEqual([])
    },
  )
})
