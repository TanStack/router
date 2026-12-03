import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Suspense } from 'react'
import {
  makeStreamSectionQueryConfig,
  makeSummaryQueryConfig,
} from '../../../shared-data'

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

function StreamSection({
  id,
  sectionIndex,
}: {
  id: string
  sectionIndex: 0 | 1 | 2
}) {
  const { data } = useSuspenseQuery(
    queryOptions(makeStreamSectionQueryConfig(id, sectionIndex)),
  )

  return (
    <section data-section={data.sectionIndex}>
      <h2>{data.heading}</h2>
      {data.items.map((item) => (
        <article className="query-item" data-id={item.id} key={item.index}>
          <h3>{item.title}</h3>
          <p>{item.summary}</p>
          <span className="query-tag">{item.tag}</span>
        </article>
      ))}
    </section>
  )
}

function QueryStreamComponent() {
  const { id } = Route.useParams()
  const { data: summary } = useSuspenseQuery(
    queryOptions(makeSummaryQueryConfig(id)),
  )

  return (
    <main>
      <header>
        <h1>{summary.title}</h1>
        <p>{summary.subtitle}</p>
      </header>
      <p>loading-section-0</p>
      <Suspense fallback={null}>
        <StreamSection id={id} sectionIndex={0} />
      </Suspense>
      <p>loading-section-1</p>
      <Suspense fallback={null}>
        <StreamSection id={id} sectionIndex={1} />
      </Suspense>
      <p>loading-section-2</p>
      <Suspense fallback={null}>
        <StreamSection id={id} sectionIndex={2} />
      </Suspense>
    </main>
  )
}
