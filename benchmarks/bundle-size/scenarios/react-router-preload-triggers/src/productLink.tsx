import {
  Link,
  activeLink,
  customActiveLink,
} from '@tanstack/react-router/future'
import {
  any,
  focus,
  hover,
  idle,
  intent,
  preloadPlan,
} from '@tanstack/react-router/triggers'

declare const __LINK_CASE__: string

const preload =
  __LINK_CASE__ === 'preload-prepared'
    ? preloadPlan({ code: idle(), data: any(hover(), focus()) })
    : (__LINK_CASE__ === 'preload-intent' ||
        __LINK_CASE__ === 'preload-active-intent') &&
      preloadPlan({ data: intent({ delay: 50 }) })
const activeProps = { className: 'selected' }
const active =
  __LINK_CASE__ === 'preload-active' ||
  __LINK_CASE__ === 'preload-active-intent'
    ? activeLink({ exact: true, activeProps })
    : __LINK_CASE__ === 'preload-custom'
      ? customActiveLink({
          match: ({ current, next }) =>
            current.pathname === next.pathname && !current.search.preview,
          activeProps,
        })
      : undefined

export function ProductLink() {
  return (
    <Link to="/product" active={active} preload={preload}>
      View product
    </Link>
  )
}
