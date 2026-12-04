// A package module's import of a denied module is judged by what the final client bundle holds
// (SPEC J6.4): an importer the build drops reports nothing, as protection off ships nothing of it.
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { dep, inCase, marked, outcomesOfCases } from './kept-importer-cases'
import type { KeptCase } from './kept-importer-cases'

const cases: Array<KeptCase & { on: Array<string> | null; off: boolean }> = [
  {
    name: 'an import() of a marked file a package module also re-exports unused, reading nothing of it',
    files: {
      ...dep({
        'index.js': `export { secret } from './marked.js'\nexport const load = () => import('./marked.js').then(() => 'loaded')\n`,
        'marked.js': marked,
      }),
      'src/entry.ts': `import { load } from 'dep'\nexport const read = () => load()\n`,
    },
    on: ['node_modules/dep/marked.js'],
    off: true,
  },
  {
    name: 'an import() of a marked file a package module writes, reading nothing of it',
    files: {
      ...dep({
        'index.js': `export const x = () => import('./marked.js').then(() => 'dep')\n`,
        'marked.js': marked,
      }),
      'src/entry.ts': `import { x } from 'dep'\nexport const read = () => x()\n`,
    },
    on: ['node_modules/dep/marked.js'],
    off: true,
  },
  {
    name: 'an unused module of a sideEffects: false package importing a marked file bare',
    files: {
      ...dep(
        {
          'index.js': `export { x } from './client.js'\nexport { y } from './server.js'\n`,
          'client.js': `export const x = () => 'dep'\n`,
          'server.js': `import './guard.js'\nexport const y = () => 'MARK_SECRET'\n`,
          'guard.js': marked,
        },
        { sideEffects: false },
      ),
      'src/entry.ts': `import { x } from 'dep'\nexport const read = () => x()\n`,
    },
    on: null,
    off: false,
  },
  {
    name: 'a package only a dead import() loads, importing a marked file bare',
    files: {
      ...dep({
        'index.js': `import './marked.js'\nexport const init = () => 'dep'\n`,
        'marked.js': marked,
      }),
      'src/service.ts': `export const lazy = () => import('dep')\nexport const current = () => 'client'\n`,
      'src/entry.ts': `import { current } from './service'\nexport const read = () => current()\n`,
    },
    on: null,
    off: false,
  },
  {
    name: 'a used module of a sideEffects: false package importing a marked file bare',
    files: {
      ...dep(
        {
          'index.js': `export { x } from './client.js'\n`,
          'client.js': `import './guard.js'\nexport const x = () => 'dep'\n`,
          'guard.js': marked,
        },
        { sideEffects: false },
      ),
      'src/entry.ts': `import { x } from 'dep'\nexport const read = () => x()\n`,
    },
    on: null,
    off: false,
  },
  {
    name: 'an unused import of a marked file in a package module that runs',
    files: {
      ...dep({
        'index.js': `import { secret } from './marked.js'\nexport const x = () => 'dep'\n`,
        'marked.js': marked,
      }),
      'src/entry.ts': `import { x } from 'dep'\nexport const read = () => x()\n`,
    },
    on: ['node_modules/dep/marked.js'],
    off: true,
  },
]

describe.each(startBundlers)('%s build', (bundler) => {
  let outcomes: ReturnType<typeof outcomesOfCases> | undefined
  test.each(cases.map((c, i) => ({ ...c, i })))(
    '$name: protection on and off',
    async ({ i, name, on, off }) => {
      const outcome = (await (outcomes ??= outcomesOfCases(bundler, cases))).of(
        i,
      )
      const expectedOn = on?.map((file) => inCase(name, file)) ?? null
      expect({
        on: { failedAt: outcome.failedAt, shipped: outcome.mocked.shipped },
        mockReported: outcome.mocked.reported,
        off: { shipped: outcome.offShipped },
      }).toEqual({
        on: { failedAt: expectedOn, shipped: false },
        mockReported: expectedOn ?? [],
        off: { shipped: off },
      })
    },
  )

  test("the refusing cases' error-mode build fails with their importers, and no other", async () => {
    expect(
      (await (outcomes ??= outcomesOfCases(bundler, cases))).refused,
    ).toEqual(
      cases
        .flatMap(({ name, on }) =>
          (on ?? []).map((file) => `client ${inCase(name, file)}`),
        )
        .sort(),
    )
  })
})
