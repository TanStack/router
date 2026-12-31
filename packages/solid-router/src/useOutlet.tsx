import * as Solid from 'solid-js'
import { _createPageRouter, _getOutletKey } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Outlet } from './Match'
import { createLinkLocation, nearestMatchContext } from './matchContext'
import { routerContext } from './routerContext'
import { useRouter } from './useRouter'

/**
 * A page that `useOutlet` returns.
 *
 * @experimental
 */
export interface OutletPage {
  /** Names the page: its route and path params. */
  key: string
  /** Renders the page. */
  Page: Solid.Component
}

/**
 * Returns the page below this route as a component that can stay rendered after
 * the router has left the page, for example to keep it mounted. The page then
 * keeps its last params, search, loader data and location.
 *
 * @experimental
 * @returns The page, or `undefined` if there is no child route.
 * @link https://tanstack.com/router/latest/docs/framework/solid/api/router/useOutletHook
 */
export function useOutlet(): Solid.Accessor<OutletPage | undefined> {
  const router = useRouter()
  const nearest = Solid.useContext(nearestMatchContext)
  const routeId = nearest[0 /* route id */]()

  const getPage = (last?: OutletPage) => {
    const key = nearest[3 /* isFailureView */]
      ? undefined
      : _getOutletKey(router.stores.published.get(), routeId)
    if (key === last?.key) {
      return last
    }
    return key ? { key, Page: () => render(key) } : undefined
  }

  // The server renders the same components, hydration counts them.
  const render = (key: string) => {
    let page = router
    let match = nearest
    if (!(isServer ?? router.isServer)) {
      page = _createPageRouter(router, routeId, key, (read) => ({
        get: Solid.createMemo(read),
      }))
      match = [
        nearest[0],
        Solid.createMemo(() =>
          page.stores.published
            .get()
            .find((match) => match.routeId === routeId),
        ),
        createLinkLocation(page, routeId),
      ]
    }
    return (
      <routerContext.Provider value={page}>
        <nearestMatchContext.Provider value={match}>
          <Outlet />
        </nearestMatchContext.Provider>
      </routerContext.Provider>
    )
  }

  if (isServer ?? router.isServer) {
    const page = getPage()
    return () => page
  }
  return Solid.createMemo(getPage)
}
