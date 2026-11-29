/**
 * SPEC J6.1 with RSC on Vite: a `'use client'` module's imports are judged where its code runs. Runs alone
 * (`unitAloneTests`): `@vitejs/plugin-rsc` keeps the provider runner in a process-global the last RSC server sets.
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

// the provider holds only client references: no violation in rsc; SSR runs the code, so one there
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
