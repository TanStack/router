/**
 * Import protection's `'use client'` exception with RSC on Vite: a
 * `'use client'` module's imports are judged where its code runs, not in the
 * provider (SPEC J6.1). The other RSC rows: start-compiler-rsc.test.ts.
 *
 * Its host is unshared (an `onViolation` callback) and runs in a process of
 * its own (`unitAloneTests` in vite.config.ts): `@vitejs/plugin-rsc` keeps
 * the runner SSR reaches the provider through in one process-global, set by
 * the last RSC dev server created, so a shared RSC host of the same process
 * could no longer call its provider once this one closed.
 */
import { beforeAll, expect, test } from 'vitest'
import { closeAfterAll } from './file-end'
import { createStartHost } from './start-host'
import type { StartHost } from './start-host'

const violations: Array<{ env: string; importer: string; specifier: string }> =
  []
let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() =>
    createStartHost({
      rsc: true,
      start: {
        importProtection: {
          behavior: 'mock',
          onViolation: (info: (typeof violations)[number]) => {
            violations.push(info)
          },
        },
      },
    }),
  )
}, 60_000)

// The RSC plugin replaces the module by client references in the provider:
// nothing of its code runs there, so its `.client` import is no violation in
// the rsc environment; SSR runs it, so it is one there (and gets the mock).
test("a 'use client' module's .client import is judged in SSR, not in the rsc environment", async () => {
  const c = await host.case({
    'label.client.ts': `export const label = () => 'MARK_CLIENT_LABEL'\n`,
    'module.tsx': `'use client'
import { label } from './label.client'
export function Box() {
  return <span>{label()}</span>
}
`,
  })
  const reported = () =>
    violations
      .filter(({ importer }) => importer.includes(c.dir))
      .map(({ env, specifier }) => `${env} ${specifier}`)
  expect((await c.rsc()).Box.$$typeof).toBe(
    Symbol.for('react.client.reference'),
  )
  expect(reported()).toEqual([])
  await c.ssr()
  expect(reported()).toEqual(['ssr ./label.client'])
})
