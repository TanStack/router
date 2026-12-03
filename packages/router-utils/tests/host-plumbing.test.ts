/**
 * What the compiler hands its hosts besides code: the files a compile
 * depends on, its located diagnostics, the texts of emitted maps. Sole
 * coverage: no oracle app names a source by a `file:` URL of another host,
 * builds under a path with a `#` on Rsbuild, or reads a compile's read list.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

import { emittedMapTexts, locateDiagnostics } from '../src/compiler'
import { MemoryHost } from './helpers'
import type { EmittedMapsCompilerLike, Planner } from '../src/compiler'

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

describe('the fill of an emitted map', () => {
  it('skips a source named by a file URL of another host', () => {
    // (the reads the fill makes; none reaches a disk or a network)
    const reads: Array<string> = []
    const read = vi.spyOn(fs, 'readFileSync').mockImplementation((file) => {
      reads.push(String(file))
      throw new Error('ENOENT')
    })
    // (absolute on this system: a drive letter on Windows)
    const app = path.resolve('/app')
    let compilationHook!: (compilation: never) => void
    const compiler: EmittedMapsCompilerLike = {
      context: app,
      options: {
        devtool: 'source-map',
        output: { path: path.join(app, 'dist') },
      },
      webpack: {
        Compilation: { PROCESS_ASSETS_STAGE_DEV_TOOLING: 0 },
        sources: { RawSource: class {} as never },
      },
      hooks: {
        thisCompilation: { tap: (_, fn) => (compilationHook = fn as never) },
        watchRun: { tap: () => {} },
      },
    }
    const record = emittedMapTexts(compiler, 'dev', () => true)!
    expect(record(path.join(app, 'src/a.ts'), 'A')).toBe(true)
    let processAssets!: (
      assets: Record<string, { source: () => unknown }>,
    ) => void
    const updated: Array<string> = []
    compilationHook({
      outputOptions: { path: path.join(app, 'dist') },
      chunks: [{ hash: 'h', files: ['main.js'], auxiliaryFiles: [] }],
      getAsset: (name: string) =>
        name === 'main.js'
          ? { info: { related: { sourceMap: 'main.js.map' } } }
          : { info: {} },
      hooks: {
        processAssets: {
          tap: (_: unknown, fn: typeof processAssets) => (processAssets = fn),
        },
      },
      updateAsset: (name: string) => updated.push(name),
    } as never)
    const map = {
      version: 3,
      sources: [
        'file://buildhost/x.ts',
        pathToFileURL(path.join(app, 'src/b.ts')).href.replace(
          'file:///',
          'file://localhost/',
        ),
        'webpack:///./src/a.ts',
      ],
      mappings: '',
    }
    processAssets({
      'main.js': { source: () => '' },
      'main.js.map': { source: () => JSON.stringify(map) },
    })
    read.mockRestore()
    expect(updated).toEqual(['main.js.map'])
    // (`localhost` is this system)
    expect(reads).toEqual([path.join(app, 'src/b.ts')])
  })
})
