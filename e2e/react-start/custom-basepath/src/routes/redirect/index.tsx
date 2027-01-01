import { ClientOnly, Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/redirect/')({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div className="p-2 flex gap-2">
      <ClientOnly>
        <span data-testid="redirect-hydrated" hidden />
      </ClientOnly>
      <Link to="/redirect/throw-it">
        <div data-testid="link-to-throw-it">Throw It</div>
      </Link>
    </div>
  )
}
