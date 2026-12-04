/**
 * The raw facts cache answers a module's marker the same through its
 * shortcut (`marker`, which skips the parse of a text without a marker
 * literal) and its full facts (`get`), and keeps an opaque module opaque.
 * Sole coverage: which read path answers first depends on the order of
 * other modules' compiles, which no oracle test controls.
 */
import { describe, expect, it } from 'vitest'
import { RawFactsCache } from '../src/compiler'

function cacheOf(
  files: Record<string, string>,
  opaque?: (path: string) => boolean,
) {
  return new RawFactsCache({
    readFile: (path) => Promise.resolve(files[path] ?? null),
    loadVirtual: () => Promise.resolve(null),
    opaque,
  })
}

describe("a module's marker", () => {
  it('stays the last parsed one after a save that stops parsing, whichever read comes first', async () => {
    const files = { '/a.ts': `import 'client-only'\nexport const x = 1\n` }
    const cache = cacheOf(files)
    expect(await cache.marker('/a.ts', 'client')).toBe('client-only')
    files['/a.ts'] = 'export const ='
    cache.markStale('/a.ts')
    expect(await cache.marker('/a.ts', 'client')).toBe('client-only')
    expect((await cache.get('/a.ts', 'client')).targetFacts.marker).toBe(
      'client-only',
    )
  })
})

describe("a module's imports", () => {
  it.each([
    {
      shape: 'a marker with a query the compiler adds',
      text: `import 'server-only?tss-real'\nimport './a'\n`,
      marker: 'server-only',
      imports: ['./a'],
    },
    {
      shape: 'an escaped spelling of a marker',
      text: `import '\\x73erver-only'\nimport './a'\n`,
      marker: null,
      imports: ['server-only', './a'],
    },
  ])(
    'hold every import but the one its marker is read from: $shape',
    async ({ text, marker, imports }) => {
      const cache = cacheOf({ '/m.ts': text })
      const { targetFacts } = await cache.get('/m.ts', 'client')
      expect({
        marker: targetFacts.marker,
        imports: targetFacts.imports,
      }).toEqual({ marker, imports })
    },
  )
})

describe('an opaque module', () => {
  it('keeps its last marker after a save that stops parsing', async () => {
    const path = '/node_modules/.vite/deps/x.js'
    const files = { [path]: `import 'server-only'\nexport const x = 1\n` }
    const cache = cacheOf(files, () => true)
    expect(await cache.marker(path, 'client')).toBe('server-only')
    files[path] = `import 'server-only'\nexport const x =`
    cache.markStale(path)
    expect(await cache.marker(path, 'client')).toBe('server-only')
    expect((await cache.get(path, 'client')).targetFacts.marker).toBe(
      'server-only',
    )
  })

  it('has no summary when its text mentions a marker', async () => {
    const path = '/node_modules/.vite/deps/x.js'
    const cache = cacheOf(
      { [path]: '// docs: server-only\nexport const named = 1\n' },
      () => true,
    )
    expect((await cache.get(path, 'client')).summary).toBeNull()
    expect(
      (await cache.getTarget(path, 'client')).targetFacts.exportNames,
    ).toEqual(['named'])
  })
})
