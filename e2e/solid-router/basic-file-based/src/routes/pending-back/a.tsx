import { Link, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/pending-back/a')({
  component: PendingBackA,
  ssr: false,
})

function PendingBackA() {
  return (
    <>
      <h1 data-testid="pending-back-a">A</h1>
      <Link to="/pending-back/a" data-testid="pending-back-a-link">
        Go to A
      </Link>
      <Link to="/pending-back/b" data-testid="pending-back-b-link">
        Go to B
      </Link>
    </>
  )
}
