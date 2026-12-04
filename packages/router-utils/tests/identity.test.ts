import { describe, expect, it } from 'vitest'
import {
  canonicalJson,
  deriveId,
  displayPath,
  identify,
  isAssetId,
  isSplitGroupValue,
  langFromId,
  pathOfId,
  revision,
  webpackResourceId,
} from '../src/compiler'

describe('identity', () => {
  it('canonicalises only owned keys and keeps foreign queries verbatim', () => {
    const id = identify('/app/page.tsx?flavour=b&tsr-split=component')
    expect(id.canonicalId).toBe('/app/page.tsx?flavour=b')
    expect(id.path).toBe('/app/page.tsx')
    expect(id.foreignQuery).toBe('flavour=b')
    expect(id.derived).toEqual({ kind: 'split', value: 'component' })
    expect(id.lang).toBe('tsx')
    expect(
      identify('/app/page.tsx?tsr-split=component&flavour=b').canonicalId,
    ).toBe('/app/page.tsx?flavour=b')
    expect(identify('/app/page.tsx?raw').canonicalId).toBe('/app/page.tsx?raw')
    expect(identify('/app/page.tsx?raw').derived).toBeNull()
  })

  it("gives an asset query (`?raw`, `?url`, `?worker`) no language: its module is not the file's code", () => {
    expect(
      [
        '/app/page.tsx?raw',
        '/app/page.ts?v=1&url',
        '/app/worker.ts?worker',
        '/app/esbuild.wasm?url',
        // the worker's own code is code
        '/app/worker.ts?worker_file&type=module',
        '/app/page.tsx?rawish',
        '/app/page.tsx?raw#a',
        // no bundler inlines a script: its code
        '/app/page.ts?inline',
      ].map(langFromId),
    ).toEqual([null, null, null, null, 'ts', 'tsx', 'tsx', 'ts'])
  })

  it('tells an asset id (the file’s text, URL, inline data or worker) from a script’s code', () => {
    expect(
      [
        '/app/page.ts?raw',
        '/app/logo.svg?inline',
        '/app/notes.txt?url',
        '/app/page.ts?inline',
        '/app/page.ts',
        '/app/logo.svg',
      ].map(isAssetId),
    ).toEqual([true, true, true, false, false, false])
  })

  it("`pathOfId` is `identify`'s path for every id shape", () => {
    for (const id of [
      '/app/page.tsx',
      '/app/page.tsx?flavour=b&tsr-split=component',
      '/app/C#/page.tsx',
      '/app/C#/page.tsx?raw#frag',
      '/app/page.tsx?',
      '\0virtual:x',
      '\0virtual:x?side=1',
      'virtual:y?tsr-split=component',
      '/@id/__x00__virtual:z',
    ]) {
      expect(pathOfId(id)).toBe(identify(id).path)
    }
  })

  it('never canonicalises virtual ids beyond owned keys', () => {
    const v = identify('\0virtual:thing?x=1')
    expect(v.canonicalId).toBe('\0virtual:thing?x=1')
    expect(v.lang).toBeNull()
  })

  it('derives ids by appending the owned key to the existing query', () => {
    expect(
      deriveId('/app/page.tsx?flavour=b', {
        kind: 'split',
        value: 'component',
      }),
    ).toBe('/app/page.tsx?flavour=b&tsr-split=component')
    expect(deriveId('/app/page.tsx', { kind: 'hydrate', value: 'h1' })).toBe(
      '/app/page.tsx?tss-hydrate=h1',
    )
    expect(deriveId('/app/page.tsx', { kind: 'provider', value: '' })).toBe(
      '/app/page.tsx?tss-serverfn-split',
    )
    expect(identify('/app/page.tsx?tss-serverfn-split').derived).toEqual({
      kind: 'provider',
      value: '',
    })
  })

  // no producer encodes an owned value: a decoded one would name another id
  it('reads an owned value as written', () => {
    const id = '/app/page.tsx?tsr-split=a%20b'
    const parsed = identify(id)
    expect(parsed.derived).toEqual({ kind: 'split', value: 'a%20b' })
    expect(deriveId(parsed.canonicalId, parsed.derived!)).toBe(id)
  })

  it("names a file's shared module 'shared'", () => {
    const shared = deriveId('/app/page.tsx?flavour=b', {
      kind: 'shared',
      value: '',
    })
    expect(shared).toBe('/app/page.tsx?flavour=b&tsr-split=shared')
    const parsed = identify(shared)
    expect(parsed.canonicalId).toBe('/app/page.tsx?flavour=b')
    expect(parsed.derived?.kind).toBe('shared')
    expect(deriveId(parsed.canonicalId, parsed.derived!)).toBe(shared)
  })

  it('tells a split group value from the shared value', () => {
    for (const base of [
      '/app/page.tsx',
      '/app/Page.vue?vue&type=script&lang.ts',
    ]) {
      for (const q of [
        { kind: 'split', value: 'component' },
        { kind: 'split', value: 'component~loader' },
        { kind: 'shared', value: '' },
      ] as const) {
        const id = deriveId(base, q)
        const value = new URLSearchParams(id.slice(id.indexOf('?') + 1)).get(
          'tsr-split',
        )!
        expect(isSplitGroupValue(value), id).toBe(q.kind === 'split')
      }
    }
  })

  it('keeps a trailing language key of a foreign query last', () => {
    const sfc = '/app/Page.vue?vue&type=script&lang.ts'
    const handler = deriveId(sfc, { kind: 'handler', value: '' })
    expect(handler).toBe(
      '/app/Page.vue?vue&type=script&tss-serverfn-handler&lang.ts',
    )
    expect(identify(handler)).toMatchObject({
      canonicalId: sfc,
      derived: { kind: 'handler', value: '' },
      lang: 'ts',
    })
    expect(
      deriveId('/app/Page.vue?lang.tsx#f', { kind: 'split', value: 'a' }),
    ).toBe('/app/Page.vue?tsr-split=a&lang.tsx#f')
    // `lang` with a value is an ordinary key
    expect(deriveId('/app/x.ts?lang=ts', { kind: 'handler', value: '' })).toBe(
      '/app/x.ts?lang=ts&tss-serverfn-handler',
    )
  })

  it('derives the language from the id, query-aware', () => {
    expect(
      [
        '/a/b.ts?tsr-split=component',
        '/a/b.js',
        '/a/b.mjs?x',
        '/a/comp.vue?vue&type=script&lang.ts',
        '/a/comp.vue?vue&type=script&lang.tsx',
        '/a/style.css',
        '/a/comp.vue',
      ].map(langFromId),
    ).toEqual(['ts', 'jsx', 'jsx', 'ts', 'tsx', null, null])
  })

  // Vite and Rspack hand ids with `#`, spaces, `%` and non-ASCII as they are
  it('keeps a # of the path and reads a fragment only after the query', () => {
    const plain = identify('/home/me/C#/project #2/src/routes/a.tsx')
    expect(plain.path).toBe('/home/me/C#/project #2/src/routes/a.tsx')
    expect(plain.canonicalId).toBe('/home/me/C#/project #2/src/routes/a.tsx')
    expect(plain.lang).toBe('tsx')
    expect(plain.derived).toBeNull()

    const split = identify('/home/me/C#/src/a.tsx?tsr-split=component')
    expect(split.path).toBe('/home/me/C#/src/a.tsx')
    expect(split.canonicalId).toBe('/home/me/C#/src/a.tsx')
    expect(split.derived).toEqual({ kind: 'split', value: 'component' })
    expect(split.lang).toBe('tsx')
    expect(
      deriveId('/home/me/C#/src/a.tsx', { kind: 'split', value: 'component' }),
    ).toBe('/home/me/C#/src/a.tsx?tsr-split=component')

    const fragment = identify(
      '/app/page.tsx?flavour=b&tsr-split=component#frag',
    )
    expect(fragment.path).toBe('/app/page.tsx')
    expect(fragment.canonicalId).toBe('/app/page.tsx?flavour=b#frag')
    expect(fragment.derived).toEqual({ kind: 'split', value: 'component' })
    expect(
      deriveId('/app/page.tsx?flavour=b#frag', {
        kind: 'split',
        value: 'component',
      }),
    ).toBe('/app/page.tsx?flavour=b&tsr-split=component#frag')

    for (const dir of [
      '/home/me/my app (2)+',
      '/home/me/caf\u00e9 \u65e5\u672c\u8a9e',
      '/home/me/100%',
    ]) {
      const id = identify(`${dir}/src/a.tsx`)
      expect(id.path).toBe(`${dir}/src/a.tsx`)
      expect(id.lang).toBe('tsx')
    }
  })

  it('writes plain data as JSON with sorted keys, and refuses anything else', () => {
    expect(
      canonicalJson({
        b: [1, undefined, null],
        a: undefined,
        c: { y: 'x', x: true },
      }),
    ).toBe('{"b":[1,null,null],"c":{"x":true,"y":"x"}}')
    expect(canonicalJson(Object.assign(Object.create(null), { a: 1 }))).toBe(
      '{"a":1}',
    )
    for (const value of [() => 1, /a/, new Map(), new Date(0), 1n]) {
      expect(() => canonicalJson({ value })).toThrow(TypeError)
    }
  })

  it('revision is stable and content-only', () => {
    expect(revision('a')).toBe(revision('a'))
    expect(revision('a')).not.toBe(revision('b'))
    expect(revision('a')).toHaveLength(22)
  })

  it('gives a webpack-family resource the id of its file, a fragment dropped', () => {
    // Rspack escapes a path's `#` as `\u200b#`, webpack as `\0#`; a fragment is a raw `#`
    expect(
      [
        '/home/me/C\u200b#/src/a.ts?x=1',
        '/home/me/C\0#/src/a.ts',
        '/app/src/secrets.ts#x',
        '/home/me/C\u200b#/src/a.ts?raw#x',
      ].map(webpackResourceId),
    ).toEqual([
      '/home/me/C#/src/a.ts?x=1',
      '/home/me/C#/src/a.ts',
      '/app/src/secrets.ts',
      '/home/me/C#/src/a.ts?raw',
    ])
  })
})

// a diagnostic names a file by the same path on every platform
describe('displayPath', () => {
  it('writes a path with `/`, with or without a root', () => {
    expect(displayPath('C:\\a\\b.ts', undefined)).toBe('C:/a/b.ts')
    expect(displayPath('C:\\app\\src\\a.ts', 'C:\\app\\')).toBe('src/a.ts')
    expect(displayPath('/elsewhere/a.ts', '/app')).toBe('/elsewhere/a.ts')
  })
})
