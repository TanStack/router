import * as Vue from 'vue'
import { renderDefaultNotFound } from './not-found'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import type { AnyRoute, NotFoundError } from '@tanstack/router-core'

/**
 * Renders a not found component for a route when no matching route is found.
 *
 * @param route - The route that triggered the not found state
 * @param data - Additional data to pass to the not found component
 * @param Component - The selected load or render fallback
 * @returns The rendered not found component or a default fallback component
 */
export function renderRouteNotFound(
  route: AnyRoute,
  data: unknown,
  Component: AnyRoute['options']['notFoundComponent'],
): Vue.VNode {
  if (!Component) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        `Warning: A notFoundError was encountered on the route with ID "${route.id}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
      )
    }

    return renderDefaultNotFound()
  }

  const props = {
    ...(data as NotFoundError),
    isNotFound: true,
    routeId: route.id,
  }
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(Component, props, 'notFoundComponent')
    : Vue.h(Component, props)
}
