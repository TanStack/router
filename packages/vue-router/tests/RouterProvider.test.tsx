import * as Vue from 'vue'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/vue'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { RouterProvider } from '../src/RouterProvider'

describe('RouterProvider', () => {
  it('should provide context through RouterProvider Wrap (via router options)', async () => {
    const ctxKey = Symbol('ctx') as Vue.InjectionKey<string>

    const rootRoute = createRootRoute({
      component: () => {
        const contextValue = Vue.inject(ctxKey)
        expect(contextValue, 'Context is not provided').not.toBeUndefined()

        return <div>{contextValue}</div>
      },
    })

    const routeTree = rootRoute.addChildren([])

    // Vue RouterProvider supports Wrap via router.options.Wrap, not as a prop
    // Use defineComponent to properly call provide() in setup
    const WrapComponent = Vue.defineComponent({
      setup(_, { slots }) {
        Vue.provide(ctxKey, 'findMe')
        return () => slots.default?.()
      },
    })

    const router = createRouter({
      routeTree,
      Wrap: WrapComponent as any,
    })

    const app = render(<RouterProvider router={router} />)

    const indexElem = await app.findByText('findMe')
    expect(indexElem).toBeInTheDocument()
  })

  it('should read the first URL with a search parser from its props', async () => {
    const rootRoute = createRootRoute()
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        const search = postsRoute.useSearch()
        return <p>{JSON.stringify(search.value)}</p>
      },
    })
    const url = `/posts?q=${btoa('{"id":42}')}`
    const history = createMemoryHistory({ initialEntries: [url] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history,
    })

    const app = render(
      <RouterProvider
        router={router}
        parseSearch={(search) =>
          JSON.parse(atob(new URLSearchParams(search).get('q')!))
        }
        stringifySearch={(search) => `?q=${btoa(JSON.stringify(search))}`}
      />,
    )

    await app.findByText('{"id":42}')
    expect(history.location.href).toBe(url)
  })
})
