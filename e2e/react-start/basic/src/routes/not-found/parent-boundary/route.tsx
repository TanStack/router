import {
  ClientOnly,
  Link,
  Outlet,
  createFileRoute,
} from '@tanstack/react-router'
import type { NotFoundRouteProps } from '@tanstack/react-router'

export const Route = createFileRoute('/not-found/parent-boundary')({
  loader: () => ({
    parentLoaderData: 'ready',
  }),
  component: RouteComponent,
  errorComponent: () => (
    <div data-testid="parent-boundary-error">
      Child unavailable
      <ClientOnly>
        <Link to="/not-found/parent-boundary">Back to parent</Link>
      </ClientOnly>
    </div>
  ),
  notFoundComponent: ParentBoundaryNotFoundComponent,
})

function RouteComponent() {
  return (
    <div data-testid="parent-layout">
      <Outlet />
    </div>
  )
}

function ParentBoundaryNotFoundComponent(props: NotFoundRouteProps) {
  const loaderData = Route.useLoaderData()

  return (
    <div data-testid="parent-boundary-notFound-component">
      <div data-testid="parent-loader-data">{loaderData.parentLoaderData}</div>
      <div data-testid="parent-boundary-notFound-source">
        {(props.data as { source?: string })?.source ?? 'unknown'}
      </div>
    </div>
  )
}
