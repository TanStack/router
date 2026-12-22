import { useQuery } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import { Show, Suspense } from 'solid-js'
import {
  makeStreamSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'

export const Route = createFileRoute('/query-stream/$id')({
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(makeSummaryQueryConfig(params.id))
    void context.queryClient.prefetchQuery(
      makeStreamSectionQueryConfig(params.id, 0),
    )
  },
  component: QueryStreamComponent,
})

function StreamSection(props: { id: string; sectionIndex: 0 | 1 | 2 }) {
  const query = useQuery(() =>
    makeStreamSectionQueryConfig(props.id, props.sectionIndex),
  )

  return (
    <Show when={query.data}>
      {(data) => (
        <section data-section={data().sectionIndex}>
          <h2>{data().heading}</h2>
          {data().items.map((item) => (
            <article class="query-item" data-id={item.id}>
              <h3>{item.title}</h3>
              <p>{item.summary}</p>
              <span class="query-tag">{item.tag}</span>
            </article>
          ))}
        </section>
      )}
    </Show>
  )
}

function QueryStreamComponent() {
  const params = Route.useParams()
  const summaryQuery = useQuery(() => makeSummaryQueryConfig(params().id))

  return (
    <main>
      <header>
        <h1>{summaryQuery.data?.title}</h1>
        <p>{summaryQuery.data?.subtitle}</p>
      </header>
      <p>loading-section-0</p>
      <Suspense fallback={null}>
        <StreamSection id={params().id} sectionIndex={0} />
      </Suspense>
      <p>loading-section-1</p>
      <Suspense fallback={null}>
        <StreamSection id={params().id} sectionIndex={1} />
      </Suspense>
      <p>loading-section-2</p>
      <Suspense fallback={null}>
        <StreamSection id={params().id} sectionIndex={2} />
      </Suspense>
    </main>
  )
}
