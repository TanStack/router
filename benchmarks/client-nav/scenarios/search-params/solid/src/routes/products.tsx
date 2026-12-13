import { createRenderEffect } from 'solid-js'
import {
  createFileRoute,
  retainSearchParams,
  stripSearchParams,
} from '@tanstack/solid-router'
import type { SearchSchemaInput } from '@tanstack/solid-router'
import {
  normalizeProductsSearch,
  productsLoaderChecksum,
  productsMarkerText,
} from '../../../shared'

export const Route = createFileRoute('/products')({
  validateSearch: (search: Record<string, unknown> & SearchSchemaInput) =>
    normalizeProductsSearch(search),
  search: {
    middlewares: [
      retainSearchParams(['perPage', 'sort']),
      stripSearchParams({ page: 1 }),
    ],
  },
  loaderDeps: ({ search }) => ({
    page: search.page,
    sort: search.sort,
    filters: search.filters,
  }),
  loader: ({ deps }) => ({
    checksum: productsLoaderChecksum(deps),
  }),
  staleTime: 1e9,
  gcTime: 1e9,
  component: ProductsPage,
})

const subscriberIndexes = Array.from({ length: 2 }, (_, index) => index)

function PerfValue(props: { value: () => number }) {
  createRenderEffect(() => {
    void props.value()
  })

  return null
}

function PageSubscriber() {
  const value = Route.useSearch({
    select: (search) => search.page * search.perPage,
  })

  return <PerfValue value={value} />
}

function FiltersSubscriber() {
  const value = Route.useSearch({
    select: (search) =>
      search.filters.categories.length +
      (search.filters.price.max - search.filters.price.min) +
      search.filters.tags.length,
  })

  return <PerfValue value={value} />
}

function QuerySubscriber() {
  const value = Route.useSearch({
    select: (search) => search.q.length + search.sort.length,
  })

  return <PerfValue value={value} />
}

function ProductsPage() {
  const search = Route.useSearch()
  const loaderData = Route.useLoaderData()

  return (
    <main>
      {subscriberIndexes.map(() => (
        <PageSubscriber />
      ))}
      {subscriberIndexes.map(() => (
        <FiltersSubscriber />
      ))}
      {subscriberIndexes.map(() => (
        <QuerySubscriber />
      ))}
      <h1>Products</h1>
      <div data-testid="products-state">{productsMarkerText(search())}</div>
      <p>{`checksum ${loaderData().checksum}`}</p>
    </main>
  )
}
