import { MatchRoute, Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/repo/issues')({
  beforeLoad: () => Promise.resolve({ list: 'Issues' }),
  notFoundComponent: () => <p>Issue not found</p>,
  component: Issues,
})

function Issues() {
  const list = Route.useRouteContext({ select: (ctx) => ctx.list })
  return (
    <>
      <header>
        {list}
        <MatchRoute to="/repo/issues/$id">
          {(params) => params && ` / ${params.id}`}
        </MatchRoute>
      </header>
      <Outlet />
    </>
  )
}
