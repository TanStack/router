/**
 * What the compiler hands its hosts besides code: the files a compile
 * depends on, its located diagnostics. Sole coverage: no oracle app builds
 * under a path with a `#` on Rsbuild, or reads a compile's read list.
 */
import { describe, expect, it } from 'vitest'

import { locateDiagnostics } from '../src/compiler'
import { MemoryHost } from './helpers'
import type { Planner } from '../src/compiler'

/** Resolves every import of the module and reads its target's marker. */
const markerReader: Planner = {
  name: 'marker-reader',
  tier: 0,
  gate: () => true,
  async prefetch(t0, ctx) {
    for (const i of t0.imports) {
      const r = await ctx.resolve(i.specifier)
      if (r) {
        await ctx.parts.marker(r)
      }
    }
  },
}

describe("a compile's dependencies", () => {
  const files = {
    '/app/a.ts': `import fs from 'node:fs'\nimport { v } from 'virtual:v'\nimport { w } from '\\0w'\nimport { d } from './d'\nexport const a = [fs, v, w, d]\n`,
    '/app/d.ts': 'export const d = 1\n',
  }
  const hostOf = () =>
    new MemoryHost({
      files,
      resolve: (s) =>
        s === './d'
          ? '/app/d.ts'
          : s.startsWith('virtual:') || s.startsWith('\0')
            ? s
            : null,
      virtual: {
        'virtual:v': 'export const v = 1\n',
        '\0w': 'export const w = 1\n',
      },
    })

  it('name no virtual module', async () => {
    const out = await hostOf().compile('/app/a.ts', [markerReader])
    expect(out?.dependencies).toEqual(['/app/d.ts'])
  })

  it('record no resolution of a builtin', async () => {
    const out = await hostOf().compile('/app/a.ts', [markerReader])
    expect(
      out?.reads?.dependencies.filter(
        (r) => r.kind === 'resolution' && r.specifier === 'node:fs',
      ),
    ).toEqual([])
  })
})

describe('a located diagnostic of a derived module', () => {
  it('names the file with its `#` unescaped', () => {
    const module = {
      buildInfo: {
        records: [{ severity: 'warning', message: 'boom', line: 2, column: 3 }],
      },
      identifier: () => 'm',
      resource: '/app/C\u200b#/a.ts?tsr-split=component',
    }
    const compilation = {
      errors: [] as Array<unknown>,
      warnings: [{ message: 'boom', module }] as Array<unknown>,
    }
    locateDiagnostics(compilation, Error, {
      field: 'records',
      errorName: 'E',
      warningName: 'W',
      tag: '[t]',
      fileOfDerived: true,
    })
    expect((compilation.warnings[0] as { file?: string }).file).toBe(
      '/app/C#/a.ts',
    )
  })
})
