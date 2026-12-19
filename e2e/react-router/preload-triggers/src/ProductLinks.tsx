import { useState } from 'react'
import { Link, createLink, useRouter } from '@tanstack/react-router'
import {
  any,
  focus,
  hover,
  idle,
  intent,
  preloadPlan,
} from '@tanstack/react-router/triggers'
import type { ComponentPropsWithRef } from 'react'

function ProductAnchor(props: ComponentPropsWithRef<'a'>) {
  return <a {...props} />
}

const StoreLink = createLink(ProductAnchor)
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

  if (router.options.defaultPreload) {
    const disabled = router.state.location.searchStr === '?defaults=disabled'
    return (
      <>
        <Link to="/product">View product</Link>
        <StoreLink
          to="/featured"
          preload={disabled ? false : preloadPlan({ data: focus() })}
        >
          Featured
        </StoreLink>
      </>
    )
  }

  return (
    <>
      <Link
        to="/product"
        preload={preloadPlan({ code: idle(), data: hover() })}
      >
        View product
      </Link>
      <StoreLink
        to={featured ? '/featured' : '/product'}
        preload={preloadPlan({
          data: any(hover(), idle({ timeout: featured ? 2000 : 1000 })),
        })}
      >
        Recommendation {count}
      </StoreLink>
      <button onClick={() => setCount(count + 1)}>Refresh</button>
      <button onClick={() => setFeatured(true)}>Show featured</button>
    </>
  )
}
