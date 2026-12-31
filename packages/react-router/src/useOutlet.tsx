'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  _createPageRouter,
  _createPageStore,
  _getOutletKey,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Outlet } from './Match'
import { failureViewContext, matchContext } from './matchContext'
import { routerContext } from './routerContext'
import { useRouter } from './useRouter'
import type { AnyRouteMatch, AnyRouter } from '@tanstack/router-core'

/**
 * Returns the page below this route as an element that can stay rendered after
 * the router has left the page, for example to animate it out or to keep it
 * mounted. The page then keeps its last params, search, loader data and
 * location. The `key` of the element names the page: its route and path params.
 *
 * @experimental
 * @returns The element, or `null` if there is no child route.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/useOutletHook
 */
export function useOutlet(): React.ReactElement | null {
  const router = useRouter()
  const routeId = React.useContext(matchContext)
  const isFailureView = React.useContext(failureViewContext) === router
  const select = (matches: Array<AnyRouteMatch>) =>
    _getOutletKey(matches, routeId)
  const id =
    (isServer ?? router.isServer)
      ? select(router.stores.published.get())
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.published, select)
  return id && !isFailureView ? (
    <OutletPage key={id} id={id} routeId={routeId!} />
  ) : null
}

// Two routes can share the component that keeps their pages, so a page brings
// the route it belongs to.
function OutletPage(props: { id: string; routeId: string }) {
  const router = useRouter()
  return (
    <routerContext.Provider
      value={
        (isServer ?? router.isServer)
          ? router
          : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
            usePageRouter(router, props)
      }
    >
      <matchContext.Provider value={props.routeId}>
        <Outlet />
      </matchContext.Provider>
    </routerContext.Provider>
  )
}

function usePageRouter(
  router: AnyRouter,
  { id, routeId }: { id: string; routeId: string },
): AnyRouter {
  const page = React.useMemo(
    () => createPage(router, routeId, id),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id names the layout, too, and the router of an outer page can be another object with the same stores
    [router.stores, id],
  )
  // Unlike other effects, this one lasts while `<Activity>` hides the page. React
  // versions without it do not end it for a page that is removed while suspended.
  if ('Activity' in React) {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    React.useInsertionEffect(page.follow, [page])
  }
  return React.useSyncExternalStore(
    page.subscribe,
    page.getRouter,
    page.getRouter,
  )
}

function createPage(router: AnyRouter, routeId: string, id: string) {
  const pageRouter = _createPageRouter(
    router,
    routeId,
    id,
    _createPageStore,
    true,
  )
  let value = pageRouter
  let isHidden: boolean
  let notify: () => void
  return {
    getRouter: () => value,
    subscribe: (onChange: () => void) => {
      notify = onChange
      isHidden = false
      return () => {
        isHidden = true
      }
    },
    follow: () =>
      pageRouter.stores.__store.subscribe(() => {
        // React shows a page again as it was, and runs its effects, before it
        // notices what has changed since `<Activity>` ended the subscriptions of
        // the page. Another object in the context renders everything that reads
        // the router in the same step.
        if (isHidden) {
          value = Object.create(pageRouter)
          notify()
        }
      }).unsubscribe,
  }
}
