import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyFn,
} from '@tanstack/react-router'
import { Link, activeLink } from '@tanstack/react-router/future'
import {
  hover,
  idle,
  intent,
  preloadPlan,
} from '@tanstack/react-router/triggers'
import { isServer } from '@tanstack/router-core/isServer'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { LINK_COUNT } from '../cases'
import { createLinkRouter } from './workload'
import type { LinkRouter } from './workload'
import type { RouterHistory } from '@tanstack/history'

import { catalogFor } from './catalog'
import type { CatalogRouter } from './catalog'
import type { LinkPlan } from '@tanstack/react-router/triggers'
const active = activeLink()
export const createCatalog = catalogFor<LinkPlan | false>(
  (item, preload, label) => (
    <Link<CatalogRouter, '/', '/product'>
      to="/product"
      search={{ item }}
      active={active}
      preload={preload}
    >
      {label}
    </Link>
  ),
)
export const inlinePlan = () => preloadPlan({ data: intent({ delay: 50 }) })
export const catalogPlan = inlinePlan()

export const serverEnvironment: boolean | undefined = isServer

const items = Array.from({ length: LINK_COUNT }, (_, index) => ({
  itemId: `item-${index % 40}`,
}))

function plan(timeout: number) {
  return preloadPlan({ code: idle({ timeout }), data: hover({ delay: 50 }) })
}
const prepared = plan(1000)

const products = Array.from({ length: 100 }, (_, id) => ({ id: String(id) }))
const warm = preloadPlan({ code: idle() })

export function mountIdleProducts(container: HTMLElement) {
  let imports = 0
  let loads = 0
  const rootRoute = createRootRoute()
  const product = createRoute({
    getParentRoute: () => rootRoute,
    path: 'products/$id',
    loader: lazyFn(async () => {
      imports++
      return { default: () => ++loads }
    }),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([product]),
    history: createMemoryHistory(),
  })
  const root = createRoot(container)
  flushSync(() => {
    root.render(
      <RouterContextProvider router={router}>
        {products.map((params) => (
          <Link<typeof router, '/', '/products/$id'>
            key={params.id}
            to="/products/$id"
            params={params}
            preload={warm}
          >
            {params.id}
          </Link>
        ))}
      </RouterContextProvider>,
    )
  })
  return {
    counts: () => [imports, loads],
    dispose() {
      root.unmount()
      router.history.destroy()
    },
  }
}

export function mountPreloadLinks(
  container: HTMLElement,
  history: RouterHistory,
  mode: 'disabled' | 'prepared' | 'inline' | 'changed',
  parentOnly: boolean,
): {
  router: LinkRouter
  render: (pass: number) => void
  unmount: () => void
  getLinkRenders: () => number
} {
  const router = createLinkRouter('shared-params', history, false)
  const root = createRoot(container)
  let linkRenders = 0
  const child = () => {
    linkRenders++
    return 'item'
  }
  function render(pass: number) {
    const timeout = mode === 'changed' && pass ? 2000 : 1000
    flushSync(() => {
      root.render(
        <RouterContextProvider router={router}>
          {items.map((params, index) => (
            <Link
              key={index}
              to="/items/$itemId"
              params={params}
              preload={
                mode === 'disabled'
                  ? false
                  : mode === 'prepared'
                    ? prepared
                    : plan(timeout)
              }
              data-pass={parentOnly ? undefined : pass}
            >
              {parentOnly ? child : params.itemId}
            </Link>
          ))}
        </RouterContextProvider>,
      )
    })
  }
  render(0)
  return {
    router,
    render,
    unmount: () => root.unmount(),
    getLinkRenders: () => linkRenders,
  }
}
