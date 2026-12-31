import { describe, expect, it } from 'vitest'
import { getScriptPreloadAttrs } from '../src/manifest'

describe('getScriptPreloadAttrs', () => {
  it('omits optional attributes for a bare module URL', () => {
    expect(getScriptPreloadAttrs(undefined, '/app.js')).toStrictEqual({
      rel: 'modulepreload',
      href: '/app.js',
      fetchPriority: 'low',
    })
  })

  it('uses manifest credentials unless a script override is supplied', () => {
    const link = { href: '/cdn.js', crossOrigin: 'use-credentials' } as const
    const manifest = { scriptFormat: 'iife' } as const
    expect(
      getScriptPreloadAttrs(manifest, link, { stylesheet: 'anonymous' }),
    ).toStrictEqual({
      rel: 'preload',
      as: 'script',
      href: '/cdn.js',
      fetchPriority: 'low',
      crossOrigin: 'use-credentials',
    })
    expect(
      getScriptPreloadAttrs(manifest, link, { script: 'anonymous' })
        .crossOrigin,
    ).toBe('anonymous')
  })
})
