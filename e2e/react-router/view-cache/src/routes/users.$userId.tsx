import { z } from 'zod'
import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { fetchUser } from '../api'
import { Counter } from '../components'
import { telemetry, useTrack } from '../telemetry'

export const Route = createFileRoute('/users/$userId')({
  // Explicit opt-in: cached even with `defaultViewCache: false`.
  // `q` feeds the loader, so each value is its own cached match and view, like
  // the data cache. `filter` only feeds the component, so typing into it
  // updates the same view in place and keeps focus.
  validateSearch: z.object({
    q: z.coerce.string().default(''),
    filter: z.coerce.string().default(''),
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ params, deps }) => fetchUser(params.userId, deps.q),
  // Each user gets its own state, also without Activity (the `cold` baseline).
  remountDeps: ({ params }) => params,
  viewCache: true,
  component: User,
})

function User() {
  const { userId } = Route.useParams()
  const { q, filter } = Route.useSearch()
  const data = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const [value, setValue] = useState(filter)
  const mountNo = useTrack(`user:${userId}`)

  useEffect(() => {
    telemetry.effectLog.push(`user:${userId}:${q}:${filter}`)
  }, [userId, q, filter])

  return (
    <section
      data-testid="user-view"
      data-param={userId}
      data-q={q}
      data-loaded={`${data.userId}|${data.q}`}
      data-filter={filter}
    >
      <h1>
        {data.name} (mount #{mountNo})
      </h1>
      <Counter testId="user-counter" />
      <p>
        <input
          aria-label={`Filter user ${userId}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            navigate({
              search: (prev) => ({ ...prev, filter: e.target.value }),
              replace: true,
            })
          }}
        />
      </p>
      <p data-testid="user-results">
        {data.results}
        {filter && `, filtered by "${filter}"`}
      </p>
    </section>
  )
}
