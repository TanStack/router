import { queryOptions, useQuery } from '@tanstack/vue-query'
import { createFileRoute } from '@tanstack/vue-router'
import { defineComponent } from 'vue'
import {
  makePrefetchedSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'

const QueryPrefetchedComponent = defineComponent({
  setup() {
    const params = Route.useParams()
    const summaryQuery = useQuery(() =>
      queryOptions(makeSummaryQueryConfig(params.value.id)),
    )
    const sectionQuery = useQuery(() =>
      queryOptions(makePrefetchedSectionQueryConfig(params.value.id)),
    )

    return () => {
      const summary = summaryQuery.data.value
      const section = sectionQuery.data.value

      return (
        <main>
          <header>
            <h1>{summary?.title}</h1>
            <p>{summary?.subtitle}</p>
          </header>
          {section ? (
            <section data-section={section.sectionIndex}>
              <h2>{section.heading}</h2>
              {section.items.map((item) => (
                <article class="query-item" data-id={item.id} key={item.index}>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <span class="query-tag">{item.tag}</span>
                </article>
              ))}
            </section>
          ) : null}
        </main>
      )
    }
  },
})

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
