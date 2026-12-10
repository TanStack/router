import { z } from 'zod'
import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { fetchUser } from '../api'
import { Counter } from '../components'
import { telemetry, useTrack } from '../telemetry'

export const Route = createFileRoute('/users/$userId')({
  // Explicit opt-in: cached even with `defaultActivity: false`.
  activity: true,
  validateSearch: z.object({ q: z.coerce.string().default('') }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ params, deps }) => fetchUser(params.userId, deps.q),
  // Each user gets its own state, also without Activity (the `cold` baseline).
  remountDeps: ({ params }) => params,
  component: User,
})

function User() {
  const { userId } = Route.useParams()
  const { q } = Route.useSearch()
  const data = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const [value, setValue] = useState(q)
  const mountNo = useTrack(`user:${userId}`)

  useEffect(() => {
    telemetry.effectLog.push(`user:${userId}:${q}`)
  }, [userId, q])

  return (
    <section
      data-testid="user-view"
      data-param={userId}
      data-q={q}
      data-loaded={`${data.userId}|${data.q}`}
    >
      <h1>
        {data.name} (mount #{mountNo})
      </h1>
      <Counter testId="user-counter" />
      <p>
        <input
          aria-label={`Search user ${userId}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            navigate({ search: { q: e.target.value }, replace: true })
          }}
        />
      </p>
      <p data-testid="user-results">{data.results}</p>
    </section>
  )
}
