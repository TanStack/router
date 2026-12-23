import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Link } from '@tanstack/react-router/future'
import {
  any,
  focus,
  hover,
  idle,
  intent,
  preloadPlan,
} from '@tanstack/react-router/triggers'
import type { ComponentPropsWithRef } from 'react'

function ProductAnchor({
  disabled: _disabled,
  ...props
}: ComponentPropsWithRef<'a'> & { disabled: boolean }) {
  return <a {...props} />
}

const products = Array.from({ length: 10 }, (_, index) => index + 1)
const productPreload = preloadPlan({ data: intent({ delay: 50 }) })

export function ProductLinks() {
  const router = useRouter()
  const [count, setCount] = useState(0)
  const [featured, setFeatured] = useState(false)

  if ('catalog' in router.state.location.search) {
    return (
      <ul>
        {products.map((item) => (
          <li key={item}>
            <Link to="/product" search={{ item }} preload={productPreload}>
              Product {item}
            </Link>
          </li>
        ))}
      </ul>
    )
  }

  if (router.options.defaultPreloadPlan) {
    const mode = router.state.location.searchStr
    if (mode === '?defaults=inherited') {
      return <Link to="/product">View product</Link>
    }
    return (
      <Link
        as={ProductAnchor}
        to="/featured"
        preload={
          mode === '?defaults=disabled' ? false : preloadPlan({ data: focus() })
        }
      >
        Featured
      </Link>
    )
  }

  return (
    <>
      <Link
        to="/product"
        preload={preloadPlan({ code: any(idle(), focus()), data: hover() })}
      >
        View product
      </Link>
      <Link
        as={ProductAnchor}
        to={featured ? '/featured' : '/product'}
        preload={preloadPlan({
          data: any(hover(), idle({ timeout: featured ? 2000 : 1000 })),
        })}
      >
        Recommendation {count}
      </Link>
      <button onClick={() => setCount(count + 1)}>Refresh</button>
      <button onClick={() => setFeatured(true)}>Show featured</button>
    </>
  )
}
