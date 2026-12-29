import { queryOptions, useQuery } from '@tanstack/vue-query'
import { createFileRoute } from '@tanstack/vue-router'
import { Suspense, defineComponent } from 'vue'
import {
  makeStreamSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'
import type { PropType } from 'vue'

const StreamSection = defineComponent({
  props: {
    id: {
      type: String,
      required: true,
    },
    sectionIndex: {
      type: Number as PropType<0 | 1 | 2>,
      required: true,
    },
  },
  async setup(props) {
    const query = useQuery(() =>
      queryOptions(makeStreamSectionQueryConfig(props.id, props.sectionIndex)),
    )
    await query.suspense()

    return () => {
      const data = query.data.value
      if (!data) {
        return null
      }

      return (
        <section data-section={data.sectionIndex}>
          <h2>{data.heading}</h2>
          {data.items.map((item) => (
            <article class="query-item" data-id={item.id} key={item.index}>
              <h3>{item.title}</h3>
              <p>{item.summary}</p>
              <span class="query-tag">{item.tag}</span>
            </article>
          ))}
        </section>
      )
    }
  },
})

const QueryStreamComponent = defineComponent({
  setup() {
    const params = Route.useParams()
    const summaryQuery = useQuery(() =>
      queryOptions(makeSummaryQueryConfig(params.value.id)),
    )

    return () => {
      const id = params.value.id
      const summary = summaryQuery.data.value

      return (
        <main>
          <header>
            <h1>{summary?.title}</h1>
            <p>{summary?.subtitle}</p>
          </header>
          <p>loading-section-0</p>
          <Suspense>
            {{
              default: () => <StreamSection id={id} sectionIndex={0} />,
              fallback: () => null,
            }}
          </Suspense>
          <p>loading-section-1</p>
          <Suspense>
            {{
              default: () => <StreamSection id={id} sectionIndex={1} />,
              fallback: () => null,
            }}
          </Suspense>
          <p>loading-section-2</p>
          <Suspense>
            {{
              default: () => <StreamSection id={id} sectionIndex={2} />,
              fallback: () => null,
            }}
          </Suspense>
        </main>
      )
    }
  },
})

export const Route = createFileRoute('/query-stream/$id')({
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(
      queryOptions(makeSummaryQueryConfig(params.id)),
    )
    void context.queryClient.prefetchQuery(
      queryOptions(makeStreamSectionQueryConfig(params.id, 0)),
    )
  },
  component: QueryStreamComponent,
})
