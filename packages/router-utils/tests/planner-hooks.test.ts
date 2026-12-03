/**
 * Kept: the sole coverage of planner contracts of the public compiler entry
 * that no built-in planner reaches: a tier-0 planner's `plan` hook (the
 * planner guide's choice for a planner that needs only the import/export
 * tables) runs when it is the only planner admitted; an edit of the whole
 * source (a module of one statement without a final newline: every built-in
 * planner's gate needs an import, so a second statement) applies; a region
 * on an empty range is refused as an internal error.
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

it("a replacement of a module's only statement applies without a final newline", async () => {
  const replacer: Planner = {
    name: 'flavor',
    tier: 1,
    gate: () => true,
    plan(ctx) {
      ctx.replace({
        node: ctx.analysis.file.program.body[0]!,
        body: [{ k: 'text', parts: [`export const flavor = 'new'`] }],
        by: 'flavor',
      })
    },
  }
  for (const code of [
    `export const flavor = 'old'`,
    `export const flavor = 'old'\n`,
  ]) {
    const host = new MemoryHost({ files: { '/app/flavor.ts': code } })
    const out = await host.compile('/app/flavor.ts', [replacer])
    expect(out?.code).toContain(`'new'`)
    expect(out?.code).not.toContain(`'old'`)
  }
})

it('a region on an empty range fails as an internal error', async () => {
  const host = new MemoryHost({
    files: { '/app/mod.ts': `export const a = 1\n` },
  })
  const empty: Planner = {
    name: 'empty-region',
    tier: 1,
    gate: () => true,
    plan(ctx) {
      ctx.region({ start: 5, end: 5 }, 'custom')
    },
  }
  await expect(host.compile('/app/mod.ts', [empty])).rejects.toThrow(
    /^Internal compiler error in \S*mod\.ts\./,
  )
})
