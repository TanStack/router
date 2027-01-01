import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { loadRecord } from '../record'

export const Route = createFileRoute('/records/$slug')({
  loader: ({ params }) => loadRecord({ data: params.slug }),
  component: RecordPage,
})

function RecordPage() {
  const { slug, serial, tracks } = Route.useLoaderData()
  const [query, setQuery] = useState('')
  const [plays, setPlays] = useState(0)
  const matches = tracks.filter((track) =>
    track.title.toLowerCase().includes(query.toLowerCase()),
  )
  // The load client checks both data attributes and the number of tracks.
  return (
    <main data-record={slug} data-serial={serial}>
      <h1>{slug}</h1>
      <input
        aria-label="Filter tracks"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <button onClick={() => setPlays((count) => count + 1)}>
        Played {plays} times
      </button>
      <ol>
        {matches.map((track) => (
          <li key={track.id}>{track.title}</li>
        ))}
      </ol>
      <Link to="/">All records</Link>
      <footer>{serial}</footer>
    </main>
  )
}
