import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import ReactDOMServer from 'react-dom/server'
import {
  Asset,
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '../src'
import type { RouterManagedTag } from '@tanstack/router-core'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

test.each([
  ['style', { tag: 'style' }],
  ['inline CSS', { tag: 'style', inlineCss: true }],
  ['JSON-LD script', { tag: 'script', attrs: { type: 'application/ld+json' } }],
  ['JSON script', { tag: 'script', attrs: { type: 'application/json' } }],
] satisfies Array<[string, RouterManagedTag]>)(
  '%s only replaces content when it changes',
  (_name, asset: Extract<RouterManagedTag, { tag: 'style' | 'script' }>) => {
    vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    })
    const initial =
      asset.tag === 'style' ? '.asset{color:red}' : '{"value":"initial"}'
    const updated =
      asset.tag === 'style' ? '.asset{color:blue}' : '{"value":"updated"}'
    const renderAsset = (children: string, version: string) => (
      <RouterContextProvider router={router}>
        <Asset
          {...asset}
          attrs={{
            ...asset.attrs,
            'data-testid': 'asset',
            'data-version': version,
          }}
        >
          {children}
        </Asset>
      </RouterContextProvider>
    )
    const { getByTestId, rerender } = render(renderAsset(initial, 'initial'))
    const element = getByTestId('asset')
    const text = element.firstChild
    expect(element.textContent).toBe(initial)
    expect(text).not.toBeNull()

    rerender(renderAsset(initial, 'rerender'))
    expect(getByTestId('asset')).toBe(element)
    expect(element).toHaveAttribute('data-version', 'rerender')
    expect(element.firstChild).toBe(text)

    rerender(renderAsset(updated, 'updated'))
    expect(getByTestId('asset')).toBe(element)
    expect(element.textContent).toBe(updated)
    expect(element.firstChild).not.toBe(text)

    rerender(renderAsset('', 'empty'))
    expect(element.textContent).toBe('')
  },
)

test.each([undefined, '/asset.js'])(
  'injects and cleans up executable scripts with src=%s',
  (src) => {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    })
    const { unmount } = render(
      <RouterContextProvider router={router}>
        <Asset
          tag="script"
          attrs={{
            id: 'injected-asset',
            src,
            async: true,
            defer: false,
            nonce: 'asset-nonce',
            'data-empty': '',
            'data-omitted': undefined,
            suppressHydrationWarning: true,
          }}
        >
          {src ? undefined : 'void 0'}
        </Asset>
      </RouterContextProvider>,
    )
    const script =
      document.head.querySelector<HTMLScriptElement>('#injected-asset')
    expect(script).toHaveAttribute('async', '')
    expect(script).not.toHaveAttribute('defer')
    expect(script).toHaveAttribute('data-empty', '')
    expect(script).not.toHaveAttribute('data-omitted')
    expect(script).not.toHaveAttribute('suppresshydrationwarning')
    expect(script?.nonce).toBe('asset-nonce')
    expect(script?.textContent).toBe(src ? '' : 'void 0')
    expect(script?.getAttribute('src')).toBe(src ?? null)

    unmount()
    expect(script).not.toBeInTheDocument()
  },
)

test.each(['/asset.js', '//cdn.example.com/asset.js', 'http://['])(
  'reuses existing executable scripts with src=%s',
  (src) => {
    const existing = document.createElement('script')
    existing.src = src
    document.head.appendChild(existing)
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    })

    try {
      const { unmount } = render(
        <RouterContextProvider router={router}>
          <Asset tag="script" attrs={{ src }} />
        </RouterContextProvider>,
      )
      expect(Array.from(document.scripts)).toEqual([existing])

      unmount()
      expect(existing).toBeInTheDocument()
    } finally {
      existing.remove()
    }
  },
)

test.each([undefined, '', '/asset.js'])(
  'only deduplicates inline content against scripts without src (src=%s)',
  (src) => {
    const existing = document.createElement('script')
    existing.textContent = 'void 0'
    if (src !== undefined) {
      existing.setAttribute('src', src)
    }
    document.head.appendChild(existing)
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    })

    try {
      const { unmount } = render(
        <RouterContextProvider router={router}>
          <Asset tag="script">void 0</Asset>
        </RouterContextProvider>,
      )
      expect(document.scripts).toHaveLength(src === undefined ? 1 : 2)

      unmount()
      expect(Array.from(document.scripts)).toEqual([existing])
    } finally {
      existing.remove()
    }
  },
)

test('renders script assets on the server without hoisting when preventScriptHoist is set', () => {
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
  })

  try {
    const html = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <html>
          <head />
          <body>
            <Asset
              tag="script"
              attrs={{ src: '/entry.js', async: true, nonce: 'n1' }}
              preventScriptHoist
            />
            <Asset tag="script" attrs={{ id: 'inline-ssr', nonce: 'n1' }}>
              {'window.__x = 1'}
            </Asset>
            <Asset tag="script" attrs={{ id: 'empty-ssr' }}>
              {''}
            </Asset>
            <Asset tag="script" attrs={{ id: 'omitted-ssr' }} />
            <Asset tag="script" attrs={{ src: '/both.js' }}>
              {'ignored()'}
            </Asset>
          </body>
        </html>
      </RouterContextProvider>,
    )

    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.head.querySelectorAll('script')).toHaveLength(0)

    const bodyScripts = Array.from(doc.body.querySelectorAll('script'))
    expect(bodyScripts).toHaveLength(4)
    expect(bodyScripts[0]!.getAttribute('src')).toBe('/entry.js')
    expect(bodyScripts[0]!.hasAttribute('async')).toBe(true)
    expect(bodyScripts[0]!.getAttribute('nonce')).toBe('n1')
    expect(bodyScripts[1]!.getAttribute('id')).toBe('inline-ssr')
    expect(bodyScripts[1]!.textContent).toBe('window.__x = 1')
    expect(bodyScripts[2]!.getAttribute('id')).toBe('empty-ssr')
    expect(bodyScripts[2]!.textContent).toBe('')
    expect(bodyScripts[3]!.getAttribute('src')).toBe('/both.js')
    expect(bodyScripts[3]!.textContent).toBe('')
    expect(html).not.toContain('omitted-ssr')
    expect(html).not.toContain('suppressHydrationWarning')
    expect(warnSpy).toHaveBeenCalledTimes(1)
  } finally {
    warnSpy.mockRestore()
  }
})

test('renders non-script head assets directly on the server with precedence, nonce, and inlineCss', () => {
  vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')
  const existingInlineStyle = document.createElement('style')
  existingInlineStyle.setAttribute('data-tsr-inline-css', '')
  existingInlineStyle.textContent = '.client-dom-only{color:purple}'
  document.head.appendChild(existingInlineStyle)

  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
  })

  try {
    const html = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <html>
          <head>
            <Asset tag="title" attrs={{ lang: 'en' }}>
              Server Title
            </Asset>
            <Asset
              tag="meta"
              attrs={{ name: 'description', content: 'Server desc' }}
            />
            <Asset
              tag="link"
              attrs={{ rel: 'stylesheet', href: '/default-precedence.css' }}
              nonce="ssr-nonce"
            />
            <Asset
              tag="link"
              attrs={{
                rel: 'stylesheet',
                href: '/custom-precedence.css',
                precedence: 'high',
              }}
              nonce="ssr-nonce"
            />
            <Asset
              tag="link"
              attrs={{ rel: 'icon', href: '/favicon.ico' }}
              nonce="ssr-nonce"
            />
            <Asset
              tag="style"
              attrs={{ id: 'regular-style' }}
              nonce="ssr-nonce"
            >
              {'.regular{color:red}'}
            </Asset>
            <Asset tag="style" attrs={{ id: 'empty-style' }} />
            <Asset
              tag="style"
              attrs={{ id: 'inline-css-style' }}
              inlineCss
              nonce="ssr-nonce"
            >
              {'.inline{color:blue}'}
            </Asset>
            <Asset
              tag="style"
              attrs={{ id: 'inline-css-placeholder' }}
              inlineCss
              nonce="ssr-nonce"
            />
            <Asset {...({ tag: 'unknown' } as any)} />
          </head>
          <body />
        </html>
      </RouterContextProvider>,
    )

    const doc = new DOMParser().parseFromString(html, 'text/html')

    const title = doc.head.querySelector('title')
    expect(title?.textContent).toBe('Server Title')
    expect(title?.getAttribute('lang')).toBe('en')

    const meta = doc.head.querySelector('meta[name="description"]')
    expect(meta?.getAttribute('content')).toBe('Server desc')

    const defaultCss = doc.head.querySelector(
      'link[href="/default-precedence.css"]',
    )
    expect(defaultCss?.getAttribute('rel')).toBe('stylesheet')
    expect(defaultCss?.getAttribute('data-precedence')).toBe('default')
    expect(defaultCss?.getAttribute('nonce')).toBe('ssr-nonce')

    const customCss = doc.head.querySelector(
      'link[href="/custom-precedence.css"]',
    )
    expect(customCss?.getAttribute('data-precedence')).toBe('high')
    expect(customCss?.getAttribute('nonce')).toBe('ssr-nonce')

    const icon = doc.head.querySelector('link[rel="icon"]')
    expect(icon?.getAttribute('href')).toBe('/favicon.ico')
    expect(icon?.hasAttribute('data-precedence')).toBe(false)
    expect(icon?.getAttribute('nonce')).toBe('ssr-nonce')

    const regularStyle = doc.head.querySelector('style#regular-style')
    expect(regularStyle?.textContent).toBe('.regular{color:red}')
    expect(regularStyle?.getAttribute('nonce')).toBe('ssr-nonce')
    expect(regularStyle?.hasAttribute('data-tsr-inline-css')).toBe(false)

    const emptyStyle = doc.head.querySelector('style#empty-style')
    expect(emptyStyle?.textContent).toBe('')

    const inlineCssStyle = doc.head.querySelector('style#inline-css-style')
    expect(inlineCssStyle?.textContent).toBe('.inline{color:blue}')
    expect(inlineCssStyle?.getAttribute('nonce')).toBe('ssr-nonce')
    expect(inlineCssStyle?.getAttribute('data-tsr-inline-css')).toBe('')

    const inlineCssPlaceholder = doc.head.querySelector(
      'style#inline-css-placeholder',
    )
    expect(inlineCssPlaceholder?.getAttribute('data-tsr-inline-css')).toBe('')
    expect(inlineCssPlaceholder?.textContent).toBe('')

    expect(html).not.toContain('client-dom-only')
    expect(html).not.toContain('suppressHydrationWarning')
  } finally {
    existingInlineStyle.remove()
  }
})

test('renders non-script Asset outside RouterContextProvider without warning', () => {
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const html = ReactDOMServer.renderToString(
      <Asset tag="meta" attrs={{ name: 'standalone', content: 'ok' }} />,
    )
    expect(html).toBe('<meta name="standalone" content="ok"/>')
    expect(warnSpy).not.toHaveBeenCalled()
  } finally {
    warnSpy.mockRestore()
  }
})

test('preserves nonce precedence and preventScriptHoist parity on SSR Asset', () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
  })

  const html = ReactDOMServer.renderToString(
    <RouterContextProvider router={router}>
      <html>
        <head>
          <Asset
            tag="link"
            attrs={{ rel: 'stylesheet', href: '/a.css', nonce: 'attrs-nonce' }}
            nonce="prop-nonce"
          />
          <Asset
            tag="style"
            attrs={{ id: 's-override', nonce: 'attrs-nonce' }}
            nonce="prop-nonce"
          >
            {'.a{color:red}'}
          </Asset>
          <Asset
            tag="link"
            attrs={{ rel: 'stylesheet', href: '/b.css', nonce: 'attrs-only' }}
          />
        </head>
        <body>
          <Asset
            tag="script"
            attrs={{ src: '/hoisted.js', async: true }}
            preventScriptHoist={false}
          />
          <Asset
            tag="script"
            attrs={{ src: '/not-hoisted.js', async: true }}
            preventScriptHoist
          />
        </body>
      </html>
    </RouterContextProvider>,
  )

  const doc = new DOMParser().parseFromString(html, 'text/html')

  const linkOverride = doc.head.querySelector('link[href="/a.css"]')
  expect(linkOverride?.getAttribute('nonce')).toBe('prop-nonce')

  const styleOverride = doc.head.querySelector('style#s-override')
  expect(styleOverride?.getAttribute('nonce')).toBe('prop-nonce')

  // Matches client <Asset> behavior where undefined top-level nonce clears attrs.nonce
  const linkAttrsOnly = doc.head.querySelector('link[href="/b.css"]')
  expect(linkAttrsOnly?.hasAttribute('nonce')).toBe(false)

  // React hoists async src scripts into <head> unless preventScriptHoist attaches onLoad
  expect(doc.head.querySelector('script[src="/hoisted.js"]')).not.toBeNull()
  expect(doc.body.querySelector('script[src="/hoisted.js"]')).toBeNull()
  expect(doc.head.querySelector('script[src="/not-hoisted.js"]')).toBeNull()
  expect(doc.body.querySelector('script[src="/not-hoisted.js"]')).not.toBeNull()
})

test.each([
  ['true', true],
  ['false', false],
  [undefined, true],
] as const)(
  'production server isServer=true inlineCss respects TSS_INLINE_CSS_ENABLED=%s without router context',
  async (envValue, expectInlineAttr) => {
    const prev = process.env.TSS_INLINE_CSS_ENABLED
    if (envValue === undefined) {
      delete process.env.TSS_INLINE_CSS_ENABLED
    } else {
      process.env.TSS_INLINE_CSS_ENABLED = envValue
    }

    vi.resetModules()
    vi.doMock('@tanstack/router-core/isServer', () => ({ isServer: true }))

    try {
      const { Asset: ServerAsset } = await import('../src/Asset')
      const html = ReactDOMServer.renderToString(
        <ServerAsset
          tag="style"
          attrs={{ id: 'prod-inline' }}
          inlineCss
          nonce="prod-nonce"
        >
          {'.prod{color:green}'}
        </ServerAsset>,
      )

      const doc = new DOMParser().parseFromString(html, 'text/html')
      const style = doc.querySelector('style#prod-inline')
      expect(style?.textContent).toBe('.prod{color:green}')
      expect(style?.getAttribute('nonce')).toBe('prod-nonce')
      expect(style?.hasAttribute('data-tsr-inline-css')).toBe(expectInlineAttr)
    } finally {
      vi.doUnmock('@tanstack/router-core/isServer')
      vi.resetModules()
      if (prev === undefined) {
        delete process.env.TSS_INLINE_CSS_ENABLED
      } else {
        process.env.TSS_INLINE_CSS_ENABLED = prev
      }
    }
  },
)

test('direct Asset SSR does not mutate or freeze caller-owned attrs and clears style dangerouslySetInnerHTML when children is undefined', async () => {
  const rootRoute = createRootRoute({ component: () => null })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute,
    isServer: true,
  })
  await router.load()

  const linkAttrs: Record<string, any> = { rel: 'stylesheet', href: '/c.css' }
  const styleAttrs: Record<string, any> = {
    id: 'empty-style',
    dangerouslySetInnerHTML: { __html: '.stale{color:red}' },
  }
  const scriptAttrs: Record<string, any> = { src: '/direct.js', async: true }
  const metaAttrs: Record<string, any> = { name: 'robots', content: 'index' }

  const html = ReactDOMServer.renderToString(
    <RouterContextProvider router={router}>
      <Asset tag="link" attrs={linkAttrs} nonce="n1" />
      <Asset tag="style" attrs={styleAttrs} nonce="n1" />
      <Asset tag="script" attrs={scriptAttrs} preventScriptHoist />
      <Asset tag="meta" attrs={metaAttrs} />
    </RouterContextProvider>,
  )

  expect(Object.isFrozen(linkAttrs)).toBe(false)
  expect(Object.isFrozen(styleAttrs)).toBe(false)
  expect(Object.isFrozen(scriptAttrs)).toBe(false)
  expect(Object.isFrozen(metaAttrs)).toBe(false)
  expect(linkAttrs).toEqual({ rel: 'stylesheet', href: '/c.css' })
  expect(scriptAttrs).toEqual({ src: '/direct.js', async: true })

  const doc = new DOMParser().parseFromString(html, 'text/html')
  expect(doc.querySelector('style#empty-style')?.textContent).toBe('')
})
