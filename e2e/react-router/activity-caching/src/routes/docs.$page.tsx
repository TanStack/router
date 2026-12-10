import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/docs/$page')({ component: Docs })

function Docs() {
  const { page } = Route.useParams()
  const other = page === 'a' ? 'b' : 'a'
  return (
    <section data-testid="docs">
      <h1>Docs {page}</h1>
      <Link to="/docs/$page" params={{ page: other }} hash="details">
        Docs {other} details
      </Link>
      <div className="spacer" />
      <h2 id="details">Details {page}</h2>
      <div className="spacer" />
    </section>
  )
}
