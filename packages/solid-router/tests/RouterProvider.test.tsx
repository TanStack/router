import { describe, expect, it } from 'vitest'
import { render } from '@solidjs/testing-library'
import { createContext, useContext } from 'solid-js'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { RouterProvider } from '../src/RouterProvider'

describe('RouterProvider', () => {
  it('should provide context through RouterProvider Wrap', async () => {
    const ctx = createContext<string>()

    const rootRoute = createRootRoute({
      component: () => {
        const contextValue = useContext(ctx)
        expect(contextValue, 'Context is not provided').not.toBeUndefined()

        return <div>{contextValue}</div>
      },
    })

    const routeTree = rootRoute.addChildren([])
    const router = createRouter({
      routeTree,
    })

    const app = render(() => (
      <RouterProvider
        router={router}
        Wrap={(props) => {
          return <ctx.Provider value={'findMe'}>{props.children}</ctx.Provider>
        }}
      />
    ))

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
        return <p>{JSON.stringify(search())}</p>
      },
    })
    const url = `/posts?q=${btoa('{"id":42}')}`
    const history = createMemoryHistory({ initialEntries: [url] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history,
    })

    const app = render(() => (
      <RouterProvider
        router={router}
        parseSearch={(search) =>
          JSON.parse(atob(new URLSearchParams(search).get('q')!))
        }
        stringifySearch={(search) => `?q=${btoa(JSON.stringify(search))}`}
      />
    ))

    await app.findByText('{"id":42}')
    expect(history.location.href).toBe(url)
  })
})
