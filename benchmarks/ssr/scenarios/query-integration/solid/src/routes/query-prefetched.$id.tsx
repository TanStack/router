import { useQuery } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import { Show } from 'solid-js'
import {
  makePrefetchedSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'

export const Route = createFileRoute('/query-prefetched/$id')({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(makeSummaryQueryConfig(params.id)),
      context.queryClient.ensureQueryData(
        makePrefetchedSectionQueryConfig(params.id),
      ),
    ])
  },
  component: QueryPrefetchedComponent,
})

function QueryPrefetchedComponent() {
  const params = Route.useParams()
  const summaryQuery = useQuery(() => makeSummaryQueryConfig(params().id))
  const sectionQuery = useQuery(() =>
    makePrefetchedSectionQueryConfig(params().id),
  )

  return (
    <main>
      <header>
        <h1>{summaryQuery.data?.title}</h1>
        <p>{summaryQuery.data?.subtitle}</p>
      </header>
      <Show when={sectionQuery.data}>
        {(section) => (
          <section data-section={section().sectionIndex}>
            <h2>{section().heading}</h2>
            {section().items.map((item) => (
              <article class="query-item" data-id={item.id}>
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
                <span class="query-tag">{item.tag}</span>
              </article>
            ))}
          </section>
        )}
      </Show>
    </main>
  )
}
