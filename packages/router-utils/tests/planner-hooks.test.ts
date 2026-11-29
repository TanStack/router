/**
 * Kept: the sole coverage of a planner contract of the public compiler entry
 * that no built-in planner reaches: a tier-0 planner's `plan` hook (the
 * planner guide's choice for a planner that needs only the import/export
 * tables) runs when it is the only planner admitted.
 */
import { expect, it } from 'vitest'
import { MemoryHost } from './helpers'
import type { Planner } from '../src/compiler'

it('a tier-0 planner alone reports its diagnostic', async () => {
  const host = new MemoryHost({
    files: {
      '/app/theme.ts': `export const oldTheme = {}\n`,
      '/app/view.ts': `import { oldTheme } from './theme'\nexport const theme = oldTheme\n`,
    },
  })
  const reporter: Planner = {
    name: 'old-theme',
    tier: 0,
    gate: (t0) => t0.imports.some((i) => i.specifier === './theme'),
    plan(ctx) {
      ctx.diagnostic({
        by: 'old-theme',
        code: 'old-theme',
        severity: 'warning',
        message: 'Migrate the old theme.',
      })
    },
  }
  const out = await host.compile('/app/view.ts', [reporter])
  expect(out?.diagnostics.map((d) => [d.severity, d.code])).toEqual([
    ['warning', 'old-theme'],
  ])
})
