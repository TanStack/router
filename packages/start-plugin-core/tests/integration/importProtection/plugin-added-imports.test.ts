/**
 * A denied import another plugin adds after Start's compile is judged by what
 * the build keeps (SPEC J6.4): no import of it is read, so each case's denied
 * file is reported as its own violation (J6.6), and the initializer ships
 * with protection off.
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { db, inCase, outcomesOfCases } from './kept-importer-cases'
import type { KeptCase } from './kept-importer-cases'

const cases: Array<KeptCase & { on: Array<string> }> = [
  {
    name: 'a bare import of a denied file another plugin adds to a module that keeps nothing else',
    files: {
      ...db,
      'src/late.js': `export {}\n`,
      'src/entry.ts': `import './late.js'\nexport const read = () => 'client'\n`,
    },
    late: `import './db.server';\n`,
    on: ['src/db.server.ts'],
  },
  {
    name: 'a bare import of a denied file another plugin adds to a module whose export is inlined',
    files: {
      ...db,
      'src/late.js': `export const k = 1\n`,
      'src/entry.ts': `import { k } from './late.js'\nexport const read = () => k\n`,
    },
    late: `import './db.server';\n`,
    on: ['src/db.server.ts'],
  },
  {
    name: 'an import() of a denied file another plugin adds, reading nothing of it',
    files: {
      ...db,
      'src/late.js': `export const late = () => 'late'\n`,
      'src/entry.ts': `import { late } from './late.js'\nexport const read = () => late()\n`,
    },
    late: `import('./db.server').then(() => 'loaded');\n`,
    on: ['src/db.server.ts'],
  },
]

describe.each(startBundlers)('%s build', (bundler) => {
  let outcomes: ReturnType<typeof outcomesOfCases> | undefined
  test.each(cases.map((c, i) => ({ ...c, i })))(
    '$name: protection on and off',
    async ({ i, name, on }) => {
      const outcome = (await (outcomes ??= outcomesOfCases(bundler, cases))).of(
        i,
      )
      const expectedOn = on.map((file) => inCase(name, file))
      expect({
        on: { failedAt: outcome.failedAt, shipped: outcome.mocked.shipped },
        mockReported: outcome.mocked.reported,
        off: { shipped: outcome.offShipped },
      }).toEqual({
        on: { failedAt: expectedOn, shipped: false },
        mockReported: expectedOn,
        off: { shipped: true },
      })
    },
  )

  test("the refusing cases' error-mode build fails with their importers, and no other", async () => {
    expect(
      (await (outcomes ??= outcomesOfCases(bundler, cases))).refused,
    ).toEqual(
      cases
        .flatMap(({ name, on }) =>
          on.map((file) => `client ${inCase(name, file)}`),
        )
        .sort(),
    )
  })
})
