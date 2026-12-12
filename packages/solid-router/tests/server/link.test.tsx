import { renderToString } from '@solidjs/web'
import { expect, test, vi } from 'vitest'
import {
  Link,
  RouterContextProvider,
  createLink,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  useLinkProps,
} from '../../src'
import type { JSX } from '@solidjs/web'

test('SSR forwards children and handlers from useLinkProps but renders only anchor attributes on Link', async () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
  })
  await router.load()
  const onFocus = vi.fn()
  const renderChild = vi.fn(({ isActive }: { isActive: boolean }) =>
    isActive ? 'Current' : 'Other',
  )
  const html = renderToString(() => (
    <RouterContextProvider router={router}>
      {() => {
        const props = useLinkProps({
          to: '/',
          preload: false,
          onFocus,
          children: 'Child',
        })
        expect(props.onFocus).toBe(onFocus)
        expect(props.onClick).toBeTypeOf('function')
        expect(props.children).toBe('Child')
        return (
          <Link to="/" title="Home" preload="intent" onFocus={onFocus}>
            {renderChild}
          </Link>
        )
      }}
    </RouterContextProvider>
  ))
  expect(renderChild).toHaveBeenCalledTimes(1)
  expect(html).toContain('Current')
  expect(html).toContain('title="Home"')
  expect(html).toContain('href="/"')
  expect(html).not.toMatch(/\s(?:onfocus|onclick|preload|to|children)=/i)
})

test.each([
  { to: '/', href: '/' },
  { to: '/internal', href: '/internal' },
  { to: 'https://example.com/', href: 'https://example.com/' },
  { to: '/external', href: 'https://example.com/rewritten' },
  { to: 'javascript:blocked()', href: undefined },
])('SSR custom links retain caller props for $to', async ({ to, href }) => {
  let received: JSX.AnchorHTMLAttributes<HTMLAnchorElement> | undefined
  const CustomLink = createLink(
    (props: JSX.AnchorHTMLAttributes<HTMLAnchorElement>) => {
      received = { ...props }
      return <a />
    },
  )
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    isServer: true,
    rewrite: {
      output: ({ url }) =>
        url.pathname === '/external'
          ? new URL('https://example.com/rewritten')
          : url,
    },
  })
  const handlers = {
    onClick: vi.fn(),
    onBlur: vi.fn(),
    onFocus: vi.fn(),
    onMouseEnter: vi.fn(),
    onMouseLeave: vi.fn(),
    onMouseOut: vi.fn(),
    onMouseOver: vi.fn(),
    onTouchStart: vi.fn(),
  }
  const ref = vi.fn()
  const callerProps = { ref, ...handlers }
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    // The v2 provider parks a server render on the router load.
    await router.load()
    renderToString(() => (
      <RouterContextProvider router={router}>
        {() => (
          <CustomLink
            to={to}
            href={to.startsWith('/') ? undefined : 'javascript:spoofed()'}
            target="_blank"
            title="custom link"
            {...callerProps}
          />
        )}
      </RouterContextProvider>
    ))
    expect(received).toMatchObject({
      href,
      target: '_blank',
      title: 'custom link',
    })
    const receivedRef = received?.ref as (element: HTMLAnchorElement) => void
    expect(receivedRef).toBeTypeOf('function')
    const element = {} as HTMLAnchorElement
    receivedRef(element)
    expect(ref).toHaveBeenCalledExactlyOnceWith(element)
    for (const name of Object.keys(handlers) as Array<keyof typeof handlers>) {
      const handler = received?.[name] as (event: Event) => void
      expect(handler).toBeTypeOf('function')
      const event = new Event('test', { cancelable: true })
      event.preventDefault()
      handler(event)
      expect(handlers[name]).toHaveBeenCalledExactlyOnceWith(event)
    }
    if (!href) {
      expect(received).toMatchObject({ role: 'link', 'aria-disabled': 'true' })
    }
  } finally {
    warn.mockRestore()
  }
})

test.each([
  { to: 'https://example.com/', href: 'https://example.com/' },
  { to: 'myapp:open', href: 'myapp:open' },
  { to: 'javascript:alert(1)', href: undefined },
  { to: 'mailto:person@example.com', href: undefined },
  { to: '/external', href: 'https://example.com/rewritten' },
  { to: '/blocked', href: undefined },
])(
  'keeps the final SSR href safe and inactive for $to',
  async ({ to, href }) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const router = createRouter({
        routeTree: createRootRoute(),
        history: createMemoryHistory(),
        isServer: true,
        protocolAllowlist: ['http:', 'https:', 'myapp:'],
        rewrite: {
          output: ({ url }) =>
            url.pathname === '/external'
              ? new URL('https://example.com/rewritten')
              : url.pathname === '/blocked'
                ? new URL('javascript:alert(1)')
                : url,
        },
      })
      // The v2 provider parks a server render on the router load.
      await router.load()
      for (const disabled of [false, true]) {
        for (const customStyles of [false, true]) {
          const inactiveProps = customStyles
            ? {
                class: 'inactive',
                style: { color: 'red' },
                href: 'javascript:inactive()',
              }
            : undefined
          const html = renderToString(() => (
            <RouterContextProvider router={router}>
              {() => (
                <Link
                  to={to}
                  disabled={disabled}
                  href={to.startsWith('/') ? undefined : 'javascript:spoofed()'}
                  class={customStyles ? 'base' : undefined}
                  inactiveProps={inactiveProps}
                >
                  {({ isActive }) => String(isActive)}
                </Link>
              )}
            </RouterContextProvider>
          ))
          // Direct schemes retain their href when disabled; built locations do not.
          const expectedHref = disabled && to.startsWith('/') ? undefined : href
          if (expectedHref) {
            expect(html).toContain(`href="${expectedHref}"`)
          } else {
            expect(html).not.toContain('href=')
          }
          expect(html).not.toContain('javascript:')
          expect(html).not.toContain('aria-current')
          expect(html).toContain('false')
          if (disabled || !href) {
            expect(html).toContain('aria-disabled="true"')
          }
          if (customStyles) {
            expect(html).toContain('base inactive')
            expect(html).toContain('color:red')
          }
        }
      }
    } finally {
      warn.mockRestore()
    }
  },
)
