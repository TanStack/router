import * as React from 'react'
import { expectTypeOf, test } from 'vitest'
import { createRootRoute, createRoute, createRouter } from '../src'
import { Link, activeLink, customActiveLink } from '../src/future'
import { any, createTrigger, hover, preloadPlan } from '../src/triggers'
import type { ActiveLink } from '../src/future'

test('destination inference survives active rules, plans and host props', () => {
  const root = createRootRoute()
  const product = createRoute({
    getParentRoute: () => root,
    path: 'products/$id',
    validateSearch: () => ({ page: 1 }),
  })
  const router = createRouter({ routeTree: root.addChildren([product]) })
  const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
    const timer = setTimeout(fire, ms)
    return () => clearTimeout(timer)
  })
  expectTypeOf(after).parameters.toEqualTypeOf<[{ ms: number }]>()
  const plan = preloadPlan({ data: any(hover(), after({ ms: 50 })) })
  const Product = Link<typeof router, '/', '/products/$id'>
  ;<Product
    to="/products/$id"
    params={{ id: '1' }}
    search={{ page: 1 }}
    active={activeLink()}
    preload={plan}
    ref={(el) => {
      expectTypeOf(el).toEqualTypeOf<HTMLAnchorElement | null>()
    }}
  >
    {({ isActive }) => {
      expectTypeOf(isActive).toEqualTypeOf<boolean>()
      return null
    }}
  </Product>
  // @ts-expect-error a product needs its id
  ;<Product to="/products/$id" search={{ page: 1 }} />
  // @ts-expect-error page is numeric
  ;<Product to="/products/$id" params={{ id: '1' }} search={{ page: '1' }} />
  // @ts-expect-error string strategies belong to the original Link
  ;<Link to="/" preload="intent" />
  const Host = React.forwardRef<HTMLAnchorElement, { tone: string }>(
    (_, ref) => <a ref={ref} />,
  )
  ;<Link
    as={Host}
    to="/"
    tone="quiet"
    ref={React.createRef<HTMLAnchorElement>()}
  />
  // @ts-expect-error required custom host prop
  ;<Link as={Host} to="/" />
  const Variant = React.forwardRef<
    HTMLAnchorElement,
    { variant: 'icon'; glyph: string } | { variant: 'text'; label: string }
  >((_, ref) => <a ref={ref} />)
  ;<Link as={Variant} to="/" variant="text" label="Open" />
  ;<Link as={Variant} to="/" variant="icon" glyph="menu" />
  // @ts-expect-error missing the required glyph
  ;<Link as={Variant} to="/" variant="icon" />
  const NeedsHref = React.forwardRef<HTMLAnchorElement, { href: string | URL }>(
    (props, ref) => <a ref={ref} href={props.href.toString()} />,
  )
  // @ts-expect-error a disabled or blocked destination cannot supply a string href
  ;<Link as={NeedsHref} to="/" disabled />
  function IncompatibleHost(props: { disabled?: string }) {
    return <a title={props.disabled?.toUpperCase()} />
  }
  // @ts-expect-error the host receives a boolean
  ;<Link as={IncompatibleHost} to="/" />
})

test('custom matchers see unvalidated search and only opted-in hashes', () => {
  const section = customActiveLink({
    match: ({ current, next, basepath }) => {
      expectTypeOf(current.search.page).toEqualTypeOf<unknown>()
      expectTypeOf(basepath).toEqualTypeOf<string>()
      // @ts-expect-error hash matching needs includeHash
      current.hash
      return current.pathname === next.pathname
    },
  })
  expectTypeOf(section).toEqualTypeOf<ActiveLink>()
  expectTypeOf(activeLink()).toEqualTypeOf<ActiveLink>()
  customActiveLink({
    includeHash: Math.random() > 0.5,
    match: ({ next }) => {
      // @ts-expect-error a dynamic boolean does not guarantee hash access
      return next.hash === 'first'
    },
  })
  customActiveLink({
    includeHash: true,
    match: ({ current, next }) => current.hash === next.hash,
  })
})
