import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/repo')({
  beforeLoad: ({ context }) => Promise.resolve({ canEdit: context.signedIn }),
  notFoundComponent: () => <p>Repository not found</p>,
  component: Repository,
})

function Repository() {
  const canEdit = Route.useRouteContext({ select: (ctx) => ctx.canEdit })
  return (
    <>
      <header>Repository {canEdit ? 'editor' : 'viewer'}</header>
      <Outlet />
    </>
  )
}
