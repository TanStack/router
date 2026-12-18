import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import {
  makePrefetchedSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'

export const Route = createFileRoute('/query-prefetched/$id')({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(
        queryOptions(makeSummaryQueryConfig(params.id)),
      ),
      context.queryClient.ensureQueryData(
        queryOptions(makePrefetchedSectionQueryConfig(params.id)),
      ),
    ])
  },
  component: QueryPrefetchedComponent,
})

function QueryPrefetchedComponent() {
  const { id } = Route.useParams()
  const { data: summary } = useSuspenseQuery(
    queryOptions(makeSummaryQueryConfig(id)),
  )
  const { data: section } = useSuspenseQuery(
    queryOptions(makePrefetchedSectionQueryConfig(id)),
  )

  return (
    <main>
      <header>
        <h1>{summary.title}</h1>
        <p>{summary.subtitle}</p>
      </header>
      <section data-section={section.sectionIndex}>
        <h2>{section.heading}</h2>
        {section.items.map((item) => (
          <article className="query-item" data-id={item.id} key={item.index}>
            <h3>{item.title}</h3>
            <p>{item.summary}</p>
            <span className="query-tag">{item.tag}</span>
          </article>
        ))}
      </section>
    </main>
  )
}
