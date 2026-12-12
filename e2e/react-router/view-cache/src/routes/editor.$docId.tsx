import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/editor/$docId')({
  validateSearch: z.object({ ephemeral: z.boolean().default(false) }),
  // Ephemeral documents are never kept alive.
  viewCache: ({ search }) => !search.ephemeral,
  remountDeps: ({ params }) => params,
  component: Editor,
})

function Editor() {
  const { docId } = Route.useParams()
  const { ephemeral } = Route.useSearch()
  const mountNo = useTrack(`editor:${docId}`)
  return (
    <section data-testid="editor">
      <h1>
        Editor {docId}
        {ephemeral ? ' (ephemeral)' : ''} (mount #{mountNo})
      </h1>
      <textarea aria-label={`Editor ${docId}`} />
    </section>
  )
}
