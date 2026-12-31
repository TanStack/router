import { describe, expect, it } from 'vitest'
import { render } from '@solidjs/testing-library'
import { hydrate } from '@solidjs/web'
import {
  Show,
  createContext,
  createEffect,
  createRoot,
  createSignal,
  flush,
  resetErrorHalt,
  useContext,
} from 'solid-js'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
  useRouterState,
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
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    await router.load()

    const app = render(() => (
      <RouterProvider
        router={router}
        Wrap={(props) => {
          const Ctx = ctx as any
          return <Ctx value={'findMe'}>{props.children}</Ctx>
        }}
      />
    ))

    const indexElem = await app.findByText('findMe')
    expect(indexElem).toBeInTheDocument()
  })

  it('reads the rewritten location on the first render and during hydration when basepath or rewrite is passed to RouterProvider', async () => {
    for (const mode of ['render', 'hydrate'] as const) {
      for (const propKind of ['basepath', 'rewrite'] as const) {
        let fallbackMounts = 0
        let matchedMounts = 0
        let stateFallbackMounts = 0
        let stateMatchedMounts = 0

        const Fallback = () => {
          fallbackMounts++
          return <div data-testid="fallback">fallback</div>
        }
        const Matched = () => {
          matchedMounts++
          return <div data-testid="matched">matched</div>
        }
        const StateFallback = () => {
          stateFallbackMounts++
          return <span>state-fallback</span>
        }
        const StateMatched = () => {
          stateMatchedMounts++
          return <span>state-matched</span>
        }

        const rootRoute = createRootRoute({
          component: () => <div>root</div>,
        })
        const fooRoute = createRoute({
          getParentRoute: () => rootRoute,
          path: '/foo',
          component: () => <div>foo</div>,
        })
        const router = createRouter({
          routeTree: rootRoute.addChildren([fooRoute]),
          history: createMemoryHistory({ initialEntries: ['/app/foo'] }),
          InnerWrap: (props) => {
            const location = useLocation()
            const pathname = useRouterState({
              select: (s) => s.location.pathname,
            })
            return (
              <>
                <Show
                  when={location().pathname === '/foo'}
                  fallback={<Fallback />}
                >
                  <Matched />
                </Show>
                <Show when={pathname() === '/foo'} fallback={<StateFallback />}>
                  <StateMatched />
                </Show>
                {props.children}
              </>
            )
          },
        })

        const providerProps =
          propKind === 'basepath'
            ? { basepath: '/app' }
            : {
                rewrite: {
                  input: ({ url }: { url: URL }) => {
                    url.pathname = url.pathname.replace(/^\/app/, '') || '/'
                    return url
                  },
                  output: ({ url }: { url: URL }) => {
                    url.pathname = `/app${url.pathname}`
                    return url
                  },
                },
              }

        let dispose: (() => void) | undefined
        const container = document.createElement('div')
        document.body.appendChild(container)
        try {
          if (mode === 'hydrate') {
            ;(globalThis as any)._$HY = {
              r: {},
              completed: new WeakSet(),
              events: [],
            }
            dispose = hydrate(
              () => <RouterProvider router={router} {...providerProps} />,
              container,
            )
          } else {
            const app = render(() => (
              <RouterProvider router={router} {...providerProps} />
            ))
            dispose = app.unmount
          }

          expect(
            fallbackMounts,
            `${mode} (${propKind}) location fallback`,
          ).toBe(0)
          expect(matchedMounts, `${mode} (${propKind}) location matched`).toBe(
            1,
          )
          expect(
            stateFallbackMounts,
            `${mode} (${propKind}) routerState fallback`,
          ).toBe(0)
          expect(
            stateMatchedMounts,
            `${mode} (${propKind}) routerState matched`,
          ).toBe(1)
        } finally {
          dispose?.()
          container.remove()
          delete (globalThis as any)._$HY
        }
      }
    }
  })

  it('does not swallow unrelated queued effect errors when priming from the hydration registry', () => {
    const boom = new Error('queued app effect boom')
    const [trigger, setTrigger] = createSignal(0)
    const dispose = createRoot((d) => {
      createEffect(
        () => trigger(),
        (v) => {
          if (v > 0) {
            throw boom
          }
        },
      )
      return d
    })
    flush()

    const rootRoute = createRootRoute({ component: () => <div>root</div> })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>home</div>,
    })

    const routeTree = rootRoute.addChildren([indexRoute])
    const templateRouter = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    const registry: Record<string, unknown> = {}
    for (const match of templateRouter.matchRoutes(
      templateRouter.latestLocation,
    )) {
      registry[`tsr:${match.id}`] = {
        status: 'success',
        updatedAt: Date.now(),
        loaderData: match.routeId === '/' ? 'from-registry' : undefined,
      }
    }
    ;(globalThis as any)._$HY = {
      r: registry,
      completed: new WeakSet(),
      events: [],
    }

    try {
      setTrigger(1)
      let caught: unknown
      let router: ReturnType<typeof createRouter> | undefined
      try {
        router = createRouter({
          routeTree,
          history: createMemoryHistory({ initialEntries: ['/'] }),
        })
        flush()
      } catch (err) {
        caught = err
      }
      expect(caught).toBe(boom)
      expect(router?.stores.matches.get().map((m) => m.routeId)).toEqual([
        '__root__',
        '/',
      ])
    } finally {
      dispose()
      resetErrorHalt()
      delete (globalThis as any)._$HY
    }
  })
})
