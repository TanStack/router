import { DefaultGlobalNotFound } from './not-found'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import type { AnyRoute, NotFoundError } from '@tanstack/router-core'

export function renderRouteNotFound(
  route: AnyRoute,
  NotFound: AnyRoute['options']['notFoundComponent'],
  error: unknown,
) {
  if (!NotFound) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        `Warning: A notFoundError was encountered on the route with ID "${route.id}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
      )
    }
    return <DefaultGlobalNotFound />
  }

  const render = () => (
    <NotFound {...(error as NotFoundError)} isNotFound routeId={route.id} />
  )
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(render, 'notFoundComponent')
    : render()
}
