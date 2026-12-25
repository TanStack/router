import { createControlledPromise } from '@tanstack/router-core'
import { describe, expect, it, vi } from 'vitest'
import {
  buildManifest,
  resolveTransformAssetsConfig,
  transformManifestAssets,
} from '../src/transformAssetUrls'
import type { ServerManifest } from '@tanstack/router-core'

describe('transformAssets', () => {
  it('supports string shorthand', async () => {
    const config = resolveTransformAssetsConfig('https://cdn.example.com')

    expect(config.type).toBe('transform')
    if (config.type !== 'transform') {
      throw new Error('expected transform config')
    }

    expect(
      config.transformFn({
        kind: 'script',
        url: '/assets/app.js',
      }),
    ).toEqual({ href: 'https://cdn.example.com/assets/app.js' })
  })

  it('supports object return values with crossOrigin', async () => {
    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/assets/app.js'],
            css: ['/assets/app.css'],
            scripts: [
              {
                attrs: {
                  type: 'module',
                  async: true,
                  src: '/assets/entry.js',
                },
              },
            ],
          },
        },
      },
      (context) => {
        if (context.kind === 'script') {
          return {
            href: `https://cdn.example.com${context.url}`,
            crossOrigin: 'anonymous',
          }
        }

        return { href: `https://cdn.example.com${context.url}` }
      },
      { clone: true },
    )

    expect(manifest.routes.__root__?.preloads).toEqual([
      {
        href: 'https://cdn.example.com/assets/app.js',
        crossOrigin: 'anonymous',
      },
    ])
    expect(manifest.routes.__root__?.css?.[0]).toBe(
      'https://cdn.example.com/assets/app.css',
    )
    expect(manifest.routes.__root__?.scripts?.[0]).toEqual({
      attrs: {
        type: 'module',
        async: true,
        src: 'https://cdn.example.com/assets/entry.js',
        crossOrigin: 'anonymous',
      },
    })
  })

  it('preserves string preload format when transform returns no crossOrigin', async () => {
    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/assets/app.js'],
          },
        },
      },
      ({ url }) => ({ href: `https://cdn.example.com${url}` }),
      { clone: true },
    )

    expect(manifest.routes.__root__?.preloads?.[0]).toBe(
      'https://cdn.example.com/assets/app.js',
    )
  })

  it('passes script context for manifest preloads and scripts', async () => {
    const transformFn = vi.fn(({ url }) => ({
      href: `https://cdn.example.com${url}`,
    }))

    await transformManifestAssets(
      {
        scriptFormat: 'iife',
        routes: {
          __root__: {
            preloads: ['/assets/app.js'],
            scripts: [{ attrs: { src: '/assets/entry.js' } }],
          },
        },
      },
      transformFn,
    )

    expect(transformFn.mock.calls).toEqual([
      [{ kind: 'script', url: '/assets/app.js' }],
      [{ kind: 'script', url: '/assets/entry.js' }],
    ])
  })

  it('reuses transformed URLs for matching preload and script tags', async () => {
    let signature = 0
    const transformFn = vi.fn(({ url }) => ({
      href: `https://cdn.example.com${url}?sig=${++signature}`,
    }))

    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/assets/entry.js'],
            scripts: [
              {
                attrs: {
                  type: 'module',
                  async: true,
                  src: '/assets/entry.js',
                },
              },
            ],
          },
        },
      },
      transformFn,
    )

    const preload = manifest.routes.__root__?.preloads?.[0]
    const script = manifest.routes.__root__?.scripts?.[0]
    expect(preload).toBe(script?.attrs?.src)
    expect(transformFn.mock.calls).toEqual([
      [{ kind: 'script', url: '/assets/entry.js' }],
    ])
  })

  it('resolves a thenable script URL once for all preloads and the script', async () => {
    let signature = 0
    const { routes } = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/entry.js', '/entry.js'],
            scripts: [{ attrs: { src: '/entry.js' } }],
          },
        },
      },
      ({ url }) => ({
        href: url,
        then(resolve: (href: string) => void) {
          resolve(`${url}?sig=${++signature}`)
        },
      }),
    )

    expect(routes.__root__?.preloads).toEqual([
      '/entry.js?sig=1',
      '/entry.js?sig=1',
    ])
    expect(routes.__root__?.scripts?.[0]?.attrs?.src).toBe('/entry.js?sig=1')
  })

  it.each(['preloads', 'css'] as const)(
    'waits for %s when a thenable resolves later and returns void',
    async (group) => {
      const { routes } = await transformManifestAssets(
        { routes: { __root__: { [group]: ['/asset'] } } },
        ({ url }) => ({
          href: url,
          then(resolve: (href: string) => void) {
            setTimeout(() => resolve(`/cdn${url}`), 0)
          },
        }),
      )

      expect(routes.__root__?.[group]).toEqual(['/cdn/asset'])
    },
  )

  it('finishes synchronous groups before yielding and reads shared results after dispatch', async () => {
    const calls: Array<string> = []
    const shared = { href: '', crossOrigin: 'anonymous' as const }
    const result = transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/a.js', '/b.js', '/a.js'],
            css: ['/a.css', '/b.css'],
            scripts: [{ attrs: { src: '/entry.js' } }],
          },
          '/next': { preloads: ['/entry.js'] },
        },
      },
      ({ url }) => {
        calls.push(url)
        if (url.endsWith('.js')) {
          shared.href = url
          return shared
        }
        return `/cdn${url}`
      },
    )

    expect(calls).toEqual(['/a.js', '/b.js', '/a.css', '/b.css', '/entry.js'])
    const { routes } = await result
    const root = routes.__root__!
    expect(root.preloads).toEqual([
      { href: '/b.js', crossOrigin: 'anonymous' },
      { href: '/b.js', crossOrigin: 'anonymous' },
      { href: '/b.js', crossOrigin: 'anonymous' },
    ])
    expect(root.css).toEqual(['/cdn/a.css', '/cdn/b.css'])
    expect(routes['/next']?.preloads).toEqual([shared])
  })

  it('keeps shared link lists and transform results independent', async () => {
    const preloads = ['/entry.js']
    const css = ['/app.css']
    const entry = { href: '/cdn/entry.js', crossOrigin: 'anonymous' as const }
    const calls: Array<string> = []
    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads,
            css,
            scripts: [{ attrs: { src: '/entry.js', nonce: 'abc' } }],
          },
          '/other': { preloads, css },
        },
      },
      ({ kind, url }) => {
        calls.push(`${kind}:${url}`)
        return kind === 'script' ? Promise.resolve(entry) : `/cdn${url}`
      },
    )

    expect(calls).toEqual([
      'script:/entry.js',
      'stylesheet:/app.css',
      'stylesheet:/app.css',
    ])
    entry.href = '/changed.js'
    const root = manifest.routes.__root__!
    expect(root.preloads).toEqual([
      { href: '/cdn/entry.js', crossOrigin: 'anonymous' },
    ])
    expect(root.scripts?.[0]?.attrs).toEqual({
      src: '/cdn/entry.js',
      nonce: 'abc',
      crossOrigin: 'anonymous',
    })
    root.preloads!.pop()
    root.css!.pop()
    expect(manifest.routes['/other']).toEqual({
      preloads: [{ href: '/cdn/entry.js', crossOrigin: 'anonymous' }],
      css: ['/cdn/app.css'],
    })
  })

  it('starts all siblings before reporting a throw and observes pending rejections', async () => {
    const error = new Error('stylesheet failed')
    const calls: Array<string> = []
    const result = transformManifestAssets(
      {
        routes: {
          __root__: { css: ['/pending.css', '/fail.css', '/last.css'] },
          '/next': { preloads: ['/next.js'] },
        },
      },
      ({ url }) => {
        calls.push(url)
        if (url === '/fail.css') {
          throw error
        }
        return Promise.reject(new Error(url))
      },
    )
    await expect(result).rejects.toBe(error)
    expect(calls).toEqual(['/pending.css', '/fail.css', '/last.css'])
  })

  it('fills mixed link slots in order without retaining a synchronous result', async () => {
    const pending = createControlledPromise<string>()
    const shared = { href: '/before', crossOrigin: 'anonymous' as const }
    const calls: Array<string> = []
    const result = transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: ['/a', '/b', '/a', '/c'],
            css: ['/style'],
            scripts: [{ attrs: { src: '/b' } }],
          },
        },
      },
      ({ url }) => {
        calls.push(url)
        if (url === '/a') {
          return pending
        }
        return url === '/b' ? shared : url
      },
    )
    expect(calls).toEqual(['/a', '/b', '/c'])
    shared.href = '/after'
    pending.resolve('/async')
    const root = (await result).routes.__root__!
    expect(root.preloads).toEqual([
      '/async',
      { href: '/before', crossOrigin: 'anonymous' },
      '/async',
      '/c',
    ])
    expect(root.scripts?.[0]?.attrs).toEqual({
      src: '/before',
      crossOrigin: 'anonymous',
    })
    expect(calls).toEqual(['/a', '/b', '/c', '/style'])
  })

  it('keeps root route boot scripts before an iife client entry', async () => {
    const transformFn = vi.fn(({ url }) => ({
      href: `https://cdn.example.com${url}`,
    }))

    const manifest = await transformManifestAssets(
      {
        scriptFormat: 'iife',
        routes: {
          __root__: {
            preloads: ['/assets/runtime.js', '/assets/entry.js'],
            scripts: [
              { attrs: { src: '/assets/runtime.js' } },
              { attrs: { src: '/assets/entry.js' } },
            ],
          },
        },
      },
      transformFn,
    )

    expect(manifest.routes.__root__?.preloads).toEqual([
      'https://cdn.example.com/assets/runtime.js',
      'https://cdn.example.com/assets/entry.js',
    ])
    expect(manifest.routes.__root__?.scripts).toEqual([
      { attrs: { src: 'https://cdn.example.com/assets/runtime.js' } },
      { attrs: { src: 'https://cdn.example.com/assets/entry.js' } },
    ])
    expect(transformFn.mock.calls).toEqual([
      [{ kind: 'script', url: '/assets/runtime.js' }],
      [{ kind: 'script', url: '/assets/entry.js' }],
    ])
  })

  it('transforms the client entry once, together with its preload', async () => {
    const source: ServerManifest = {
      clientEntry: '/assets/entry.js',
      routes: { __root__: { preloads: ['/assets/entry.js'] } },
    }
    const transformFn = vi.fn(({ url }) => `https://cdn.example.com${url}`)

    expect(await transformManifestAssets(source, transformFn)).toEqual({
      clientEntry: 'https://cdn.example.com/assets/entry.js',
      routes: {
        __root__: { preloads: ['https://cdn.example.com/assets/entry.js'] },
      },
    })
    expect(transformFn).toHaveBeenCalledOnce()
  })

  it('loads a client entry that needs credentials with a script', async () => {
    const manifest = await transformManifestAssets(
      { clientEntry: '/assets/entry.js', routes: { __root__: {} } },
      async ({ url }) => ({ href: url, crossOrigin: 'use-credentials' }),
    )

    expect(manifest).toEqual({
      routes: {
        __root__: {
          scripts: [
            {
              attrs: {
                type: 'module',
                async: true,
                src: '/assets/entry.js',
                crossOrigin: 'use-credentials',
              },
            },
          ],
        },
      },
    })
  })

  it('does not mutate the source manifest', async () => {
    const source: ServerManifest = {
      routes: {
        __root__: {
          preloads: ['/assets/app.js'],
          css: ['/assets/app.css'],
        },
      },
    }

    const manifest = await transformManifestAssets(source, ({ url }) => ({
      href: `https://cdn.example.com${url}`,
    }))

    expect(manifest.routes.__root__?.preloads?.[0]).toBe(
      'https://cdn.example.com/assets/app.js',
    )
    expect(source.routes.__root__?.preloads?.[0]).toBe('/assets/app.js')
    expect(source.routes.__root__?.css?.[0]).toBe('/assets/app.css')
  })

  it('transforms manifest stylesheet links', async () => {
    const transformFn = vi.fn(({ url }) => ({
      href: `https://cdn.example.com${url}`,
    }))

    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            preloads: [],
            css: ['/assets/app.css'],
          },
        },
      },
      transformFn,
      { clone: true },
    )

    expect(transformFn).toHaveBeenCalledWith({
      kind: 'stylesheet',
      url: '/assets/app.css',
    })
    expect(manifest.routes.__root__?.css).toEqual([
      'https://cdn.example.com/assets/app.css',
    ])
    expect(manifest.routes.__root__?.scripts).toBeUndefined()
  })

  it('transforms existing manifest route script src values', async () => {
    const manifest = await transformManifestAssets(
      {
        routes: {
          __root__: {
            scripts: [
              {
                attrs: {
                  src: '/assets/route-script.js',
                  type: 'module',
                },
              },
            ],
          },
        },
      },
      ({ url }) => ({ href: `https://cdn.example.com${url}` }),
      { clone: true },
    )

    expect(manifest.routes.__root__?.scripts?.[0]).toEqual({
      attrs: {
        src: 'https://cdn.example.com/assets/route-script.js',
        type: 'module',
      },
    })
  })

  it('transforms CSS URLs inside inlined stylesheet templates with css-url context', async () => {
    const transformFn = vi.fn((context) => {
      if (context.kind === 'css-url') {
        return `https://cdn.example.com${context.url}`
      }

      return context.url
    })

    const manifest = await transformManifestAssets(
      {
        inlineCss: {
          styles: {
            '/assets/app.css':
              '@font-face{src:url(/assets/font.woff2)}.card{background:url(/images/bg.png)}.icon{background:url(data:image/svg+xml,foo)}',
          },
          templates: {
            '/assets/app.css': {
              strings: [
                '@font-face{src:url("',
                '")}.card{background:url("',
                '")}.icon{background:url(data:image/svg+xml,foo)}',
              ],
              urls: ['/assets/font.woff2', '/images/bg.png'],
            },
          },
        },
        routes: {
          __root__: {
            css: ['/assets/app.css'],
          },
        },
      },
      transformFn,
    )

    expect(manifest.inlineCss?.styles['/assets/app.css']).toBe(
      '@font-face{src:url("https://cdn.example.com/assets/font.woff2")}.card{background:url("https://cdn.example.com/images/bg.png")}.icon{background:url(data:image/svg+xml,foo)}',
    )
    expect(transformFn).toHaveBeenCalledWith({
      kind: 'css-url',
      url: '/assets/font.woff2',
      stylesheetHref: '/assets/app.css',
    })
    expect(transformFn).toHaveBeenCalledWith({
      kind: 'css-url',
      url: '/images/bg.png',
      stylesheetHref: '/assets/app.css',
    })
    expect(transformFn).not.toHaveBeenCalledWith({
      kind: 'css-url',
      url: 'data:image/svg+xml,foo',
      stylesheetHref: '/assets/app.css',
    })
  })

  it('leaves inlined CSS URLs unchanged when template metadata is absent', async () => {
    const transformFn = vi.fn((context) => {
      if (context.kind === 'css-url') {
        return `https://cdn.example.com${context.url}`
      }

      return context.url
    })

    const manifest = await transformManifestAssets(
      {
        inlineCss: {
          styles: {
            '/assets/app.css': '.card{background:url(/images/bg.png)}',
          },
        },
        routes: {},
      },
      transformFn,
    )

    expect(manifest.inlineCss?.styles['/assets/app.css']).toBe(
      '.card{background:url(/images/bg.png)}',
    )
    expect(transformFn).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'css-url' }),
    )
  })

  it('does not transform stylesheet link hrefs when inline CSS is enabled', async () => {
    const transformFn = vi.fn((context) => {
      if (context.kind === 'stylesheet') {
        return `https://cdn.example.com${context.url}`
      }

      return context.url
    })

    const manifest = await transformManifestAssets(
      {
        inlineCss: {
          styles: {
            '/assets/app.css': '.root{color:red}',
          },
        },
        routes: {
          __root__: {
            css: ['/assets/app.css'],
          },
        },
      },
      transformFn,
    )

    expect(manifest.routes.__root__?.css?.[0]).toBe('/assets/app.css')
    expect(transformFn).not.toHaveBeenCalledWith({
      kind: 'stylesheet',
      url: '/assets/app.css',
    })
  })

  it('keeps inline and linked CSS transforms isolated across requests', async () => {
    const source: ServerManifest = {
      inlineCss: {
        styles: { '/app.css': 'body{background:url(/bg.png)}' },
        templates: {
          '/app.css': {
            strings: ['body{background:url("', '")}'],
            urls: ['/bg.png'],
          },
        },
      },
      routes: { __root__: { css: ['/app.css'] } },
    }

    const [inline, linked] = await Promise.all([
      transformManifestAssets(source, ({ url }) => `/inline${url}`),
      transformManifestAssets(source, ({ url }) => `/linked${url}`, {
        inlineCss: false,
      }),
    ])

    expect(inline.inlineCss?.styles['/app.css']).toBe(
      'body{background:url("/inline/bg.png")}',
    )
    expect(linked.inlineCss).toBeUndefined()
    expect(linked.routes.__root__?.css).toEqual(['/linked/app.css'])
    expect(source.inlineCss?.styles['/app.css']).toBe(
      'body{background:url(/bg.png)}',
    )
  })

  it('rejects a missing inline CSS URL instead of publishing incomplete CSS', async () => {
    const assets = new Map<string, string>()
    const source = {
      inlineCss: {
        styles: { a: 'original' },
        templates: { a: { strings: ['url(', ')'], urls: ['/missing'] } },
      },
      routes: {},
    }
    await expect(
      transformManifestAssets(source, ({ url }) => assets.get(url)!),
    ).rejects.toThrow(TypeError)
    await expect(
      transformManifestAssets(source, async ({ url }) => assets.get(url)!),
    ).rejects.toThrow(TypeError)
  })

  it('visits synchronous CSS templates in rounds before transforming routes', async () => {
    const calls: Array<string> = []
    const result = transformManifestAssets(
      {
        inlineCss: {
          styles: { a: '', b: '' },
          templates: {
            a: { strings: ['', '+', ''], urls: ['a1', 'a2'] },
            b: { strings: ['', '+', ''], urls: ['b1', 'b2'] },
          },
        },
        routes: { __root__: { preloads: ['/entry.js'] } },
      },
      ({ url }) => {
        calls.push(url)
        return { href: `${url}:${calls.length}` }
      },
    )

    expect(calls).toEqual(['a1', 'b1', 'a2', 'b2', '/entry.js'])
    expect((await result).inlineCss?.styles).toEqual({
      a: 'a1:1+a2:3',
      b: 'b1:2+b2:4',
    })
  })

  it('preserves inline CSS style order when template transforms resolve out of order', async () => {
    const resolvers = new Map<string, (value: string) => void>()
    const transformFn = vi.fn((context) => {
      if (context.kind !== 'css-url') {
        return context.url
      }

      return new Promise<string>((resolve) => {
        resolvers.set(context.url, resolve)
      })
    })

    const manifestPromise = transformManifestAssets(
      {
        inlineCss: {
          styles: {
            '/assets/a.css': '.a{background:url(/assets/a.png)}',
            '/assets/b.css': '.b{background:url(/assets/b.png)}',
          },
          templates: {
            '/assets/a.css': {
              strings: ['.a{background:url("', '")}'],
              urls: ['/assets/a.png'],
            },
            '/assets/b.css': {
              strings: ['.b{background:url("', '")}'],
              urls: ['/assets/b.png'],
            },
          },
        },
        routes: {},
      },
      transformFn,
    )

    await vi.waitFor(() => {
      expect(resolvers.size).toBe(2)
    })

    resolvers.get('/assets/b.png')!('https://cdn.example.com/assets/b.png')
    resolvers.get('/assets/a.png')!('https://cdn.example.com/assets/a.png')

    const manifest = await manifestPromise

    expect(Object.keys(manifest.inlineCss!.styles)).toEqual([
      '/assets/a.css',
      '/assets/b.css',
    ])
    expect(manifest.inlineCss?.styles['/assets/a.css']).toBe(
      '.a{background:url("https://cdn.example.com/assets/a.png")}',
    )
    expect(manifest.inlineCss?.styles['/assets/b.css']).toBe(
      '.b{background:url("https://cdn.example.com/assets/b.png")}',
    )
  })

  it('clones inline CSS when building a manifest without transforms', () => {
    const source: ServerManifest = {
      inlineCss: {
        styles: {
          '/assets/app.css': '.app{color:red}',
        },
        templates: {
          '/assets/app.css': {
            strings: ['.app{background:url("', '")}'],
            urls: ['/assets/bg.png'],
          },
        },
      },
      routes: {
        __root__: {},
      },
    }

    const manifest = buildManifest(source)
    manifest.inlineCss!.styles['/assets/app.css'] = '.mutated{}'
    manifest.inlineCss!.templates!['/assets/app.css']!.urls[0] =
      '/assets/mutated.png'

    expect(source.inlineCss!.styles['/assets/app.css']).toBe('.app{color:red}')
    expect(source.inlineCss!.templates!['/assets/app.css']!.urls[0]).toBe(
      '/assets/bg.png',
    )
  })

  describe('object shorthand', () => {
    it('supports { prefix } - same as string shorthand', () => {
      const config = resolveTransformAssetsConfig({
        prefix: 'https://cdn.example.com',
      })

      expect(config.type).toBe('transform')
      expect(config.cache).toBe(true)
      if (config.type !== 'transform') throw new Error('expected transform')

      expect(
        config.transformFn({
          kind: 'script',
          url: '/assets/app.js',
        }),
      ).toEqual({ href: 'https://cdn.example.com/assets/app.js' })
    })

    it('supports { prefix, crossOrigin: string } - uniform crossOrigin', () => {
      const config = resolveTransformAssetsConfig({
        prefix: 'https://cdn.example.com',
        crossOrigin: 'anonymous',
      })

      if (config.type !== 'transform') throw new Error('expected transform')

      expect(
        config.transformFn({
          kind: 'script',
          url: '/assets/app.js',
        }),
      ).toEqual({
        href: 'https://cdn.example.com/assets/app.js',
        crossOrigin: 'anonymous',
      })

      expect(
        config.transformFn({ kind: 'stylesheet', url: '/assets/app.css' }),
      ).toEqual({
        href: 'https://cdn.example.com/assets/app.css',
        crossOrigin: 'anonymous',
      })

      expect(
        config.transformFn({
          kind: 'css-url',
          url: '/assets/font.woff2',
          stylesheetHref: '/assets/app.css',
        }),
      ).toEqual({
        href: 'https://cdn.example.com/assets/font.woff2',
      })
    })

    it('supports { prefix, crossOrigin: per-kind } - different crossOrigin per kind', () => {
      const config = resolveTransformAssetsConfig({
        prefix: 'https://cdn.example.com',
        crossOrigin: {
          script: 'anonymous',
          stylesheet: 'use-credentials',
        },
      })

      if (config.type !== 'transform') throw new Error('expected transform')

      expect(
        config.transformFn({
          kind: 'script',
          url: '/assets/app.js',
        }),
      ).toEqual({
        href: 'https://cdn.example.com/assets/app.js',
        crossOrigin: 'anonymous',
      })

      expect(
        config.transformFn({ kind: 'stylesheet', url: '/assets/app.css' }),
      ).toEqual({
        href: 'https://cdn.example.com/assets/app.css',
        crossOrigin: 'use-credentials',
      })
    })

    it('supports empty-string prefix shorthand', () => {
      const config = resolveTransformAssetsConfig('')

      if (config.type !== 'transform') throw new Error('expected transform')

      expect(
        config.transformFn({
          kind: 'script',
          url: '/assets/app.js',
        }),
      ).toEqual({ href: '/assets/app.js' })
    })

    it('applies object shorthand crossOrigin to manifest stylesheets, preloads, and scripts', async () => {
      const config = resolveTransformAssetsConfig({
        prefix: 'https://cdn.example.com',
        crossOrigin: {
          script: 'anonymous',
          stylesheet: 'use-credentials',
        },
      })

      if (config.type !== 'transform') throw new Error('expected transform')

      const manifest = await transformManifestAssets(
        {
          routes: {
            __root__: {
              preloads: ['/assets/app.js'],
              css: ['/assets/app.css'],
              scripts: [{ attrs: { src: '/assets/entry.js' } }],
            },
          },
        },
        config.transformFn,
        { clone: true },
      )

      expect(manifest.routes.__root__?.preloads).toEqual([
        {
          href: 'https://cdn.example.com/assets/app.js',
          crossOrigin: 'anonymous',
        },
      ])

      expect(manifest.routes.__root__?.css?.[0]).toEqual({
        href: 'https://cdn.example.com/assets/app.css',
        crossOrigin: 'use-credentials',
      })
      expect(manifest.routes.__root__?.scripts?.[0]).toEqual({
        attrs: {
          src: 'https://cdn.example.com/assets/entry.js',
          crossOrigin: 'anonymous',
        },
      })
    })
  })
})
