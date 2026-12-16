import { useState } from 'react'
import { Link, createLink, useRouter } from '@tanstack/react-router'
import { any, focus, hover, idle } from '@tanstack/react-router/triggers'
import type { ComponentPropsWithRef } from 'react'

function ProductAnchor(props: ComponentPropsWithRef<'a'>) {
  return <a {...props} />
}

const StoreLink = createLink(ProductAnchor)

export function ProductLinks() {
  const router = useRouter()
  const [count, setCount] = useState(0)
  const [featured, setFeatured] = useState(false)

  if (router.options.defaultPreload) {
    return router.state.location.searchStr === '?defaults=selective' ? (
      <>
        <Link to="/product" preload={{ code: 'default', data: focus() }}>
          View product
        </Link>
        <StoreLink to="/featured" preload={false}>
          Featured
        </StoreLink>
      </>
    ) : (
      <>
        <Link to="/product">View product</Link>
        <StoreLink to="/featured" preload={{ data: focus() }}>
          Featured
        </StoreLink>
      </>
    )
  }

  return (
    <>
      <Link to="/product" preload={{ code: idle(), data: hover() }}>
        View product
      </Link>
      <StoreLink
        to={featured ? '/featured' : '/product'}
        preload={{
          data: any(hover(), idle({ timeout: featured ? 2000 : 1000 })),
        }}
      >
        Recommendation {count}
      </StoreLink>
      <button onClick={() => setCount(count + 1)}>Refresh</button>
      <button onClick={() => setFeatured(true)}>Show featured</button>
    </>
  )
}
