import { Link } from '@tanstack/react-router'

declare const __LINK_CASE__: string

const activeProps = { className: 'selected' }
const activeOptions = { exact: true }

export function ProductLink() {
  return (
    <Link
      to="/product"
      activeProps={activeProps}
      activeOptions={activeOptions}
      preload={__LINK_CASE__ === 'preload-legacy-intent' && 'intent'}
    >
      View product
    </Link>
  )
}
