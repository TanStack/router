import {
  Link,
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'

const products = Array.from({ length: 10 }, (_, index) => index + 1)

export const createCatalog = catalogFor<false | 'intent'>(
  (item, preload, label) => (
    <Link<CatalogRouter, '/', '/product'>
      to="/product"
      search={{ item }}
      preload={preload}
    >
      {label}
    </Link>
  ),
)

function createCatalogRouter() {
  const root = createRootRoute()
  const loads: Array<number> = []
  const product = createRoute({
    getParentRoute: () => root,
    path: 'product',
    validateSearch: ({ item }) => ({ item: Number(item) }),
    loaderDeps: ({ search }) => ({ item: search.item }),
    loader: ({ deps }) => {
      loads.push(deps.item)
      return deps.item
    },
  })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createRouter({
    routeTree: root.addChildren([product]),
    history,
    defaultPreloadDelay: 50,
  })
  return { router, loads, history }
}

export type CatalogRouter = ReturnType<typeof createCatalogRouter>['router']

export function catalogFor<T extends false | 'intent' | object>(
  renderLink: (item: number, preload: T, label: ReactNode) => ReactNode,
) {
  return async function createCatalog(
    preload: T | (() => T),
    textOnly = false,
  ) {
    const { router, loads, history } = createCatalogRouter()
    await router.load()

    function Catalog({ sale, offset }: { sale: boolean; offset: number }) {
      return (
        <RouterContextProvider router={router}>
          <ul>
            {products.map((id) => {
              const item = id + offset
              const text = `Product ${item}${sale && item === 2 ? ' on sale' : ''}`
              return (
                <li key={item}>
                  {renderLink(
                    item,
                    typeof preload === 'function' ? preload() : preload,
                    textOnly ? text : <strong>{text}</strong>,
                  )}
                </li>
              )
            })}
          </ul>
        </RouterContextProvider>
      )
    }

    return {
      page: (sale = false, offset = 0) => (
        <Catalog sale={sale} offset={offset} />
      ),
      loads,
      destroy: history.destroy,
    }
  }
}
