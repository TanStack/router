import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { Profiler } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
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
  { type: 'application/json', src: undefined, ignored: undefined },
  { type: 'application/ld+json', src: undefined, ignored: undefined },
  { type: 'application/json', src: '/config.json', ignored: undefined },
  { type: 'application/json', src: '/config.json', ignored: '' },
])(
  'hydrates $type scripts without replaying them (src=$src, ignored=$ignored)',
  async ({ type, src, ignored }) => {
    const onRender = vi.fn()
    const content = '{"value":1}'
    const makeRouter = (isServer: boolean) =>
      createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory(),
        isServer,
      })
    const client = makeRouter(false)
    const app = (router: typeof client, source?: string) => (
      <RouterContextProvider router={router}>
        <Profiler id="data" onRender={onRender}>
          <Asset tag="script" attrs={{ type, src: source }}>
            {source ? ignored : content}
          </Asset>
        </Profiler>
      </RouterContextProvider>
    )
    const container = document.createElement('div')
    container.innerHTML = renderToString(app(makeRouter(true), src))
    const initial = container.querySelector('script')
    expect(initial).not.toBeNull()
    document.body.append(container)
    const onRecoverableError = vi.fn()
    let root: ReturnType<typeof hydrateRoot> | undefined
    try {
      await act(() => {
        root = hydrateRoot(container, app(client, src), { onRecoverableError })
      })
      expect(onRecoverableError).not.toHaveBeenCalled()
      if (src) {
        expect(initial).toHaveAttribute('src', src)
        expect(initial?.textContent).toBe('')
        expect(document.querySelector(`script[src="${src}"]`)).toBeNull()
        await act(() => root!.render(app(client)))
      } else {
        expect(container.querySelector('script')).toBe(initial)
        expect(onRender).toHaveBeenCalledTimes(1)
      }
      expect(container.querySelector('script')?.textContent).toBe(content)
    } finally {
      await act(() => root?.unmount())
      container.remove()
    }
  },
)

test('ignored children do not keep a sourced data script mounted', () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
  })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    render(
      <RouterContextProvider router={router}>
        <Asset
          tag="script"
          attrs={{ src: '/config.json', type: 'application/json' }}
        >
          {'{"ignored":true}'}
        </Asset>
      </RouterContextProvider>,
    )
    expect(document.querySelector('script[src="/config.json"]')).toBeNull()
    expect(warn).toHaveBeenCalledOnce()
  } finally {
    warn.mockRestore()
  }
})

test('preserves explicit script HTML attributes on the server', () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
  })
  const html = renderToString(
    <RouterContextProvider router={router}>
      <Asset
        tag="script"
        attrs={{
          src: '/script.js',
          dangerouslySetInnerHTML: { __html: '/* supplied */' },
        }}
      />
    </RouterContextProvider>,
  )
  expect(html).toContain('/* supplied */')
})

test('reuses an inline script with omitted conditional attributes', () => {
  const existing = document.createElement('script')
  existing.textContent = 'void 1'
  document.head.append(existing)
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
  })
  try {
    render(
      <RouterContextProvider router={router}>
        <Asset tag="script" attrs={{ type: false, nonce: false }}>
          void 1
        </Asset>
      </RouterContextProvider>,
    )
    expect(Array.from(document.scripts)).toEqual([existing])
  } finally {
    existing.remove()
  }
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

test.each([
  ['/asset.js', ''],
  ['/asset.js', 'application/javascript'],
  ['//cdn.example.com/asset.js', 'module'],
  ['http://[', ''],
])(
  'reuses existing executable scripts with src=%s and type=%s',
  (src, type) => {
    const existing = document.createElement('script')
    existing.src = src
    if (type) {
      existing.type = type
    }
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
