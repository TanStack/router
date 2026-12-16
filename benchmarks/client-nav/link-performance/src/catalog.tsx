import {
  Link,
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { LinkProps } from '@tanstack/react-router'

const products = Array.from({ length: 10 }, (_, index) => index + 1)

export async function createCatalog(preload: LinkProps['preload']) {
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
  await router.load()

  function Catalog({ sale }: { sale: boolean }) {
    return (
      <RouterContextProvider router={router}>
        <ul>
          {products.map((item) => (
            <li key={item}>
              <Link<typeof router, '/', '/product'>
                to="/product"
                search={{ item }}
                preload={preload}
              >
                <strong>{`Product ${item}${sale && item === 2 ? ' on sale' : ''}`}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </RouterContextProvider>
    )
  }

  return {
    page: (sale = false) => <Catalog sale={sale} />,
    loads,
    destroy: history.destroy,
  }
}
