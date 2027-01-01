import { ClientOnly, Link, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/error-normalization')({
  validateSearch: (search) => ({
    kind: search.kind === 'string' ? ('string' as const) : ('null' as const),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    throw deps.kind === 'string' ? 'loader failure' : null
  },
  errorComponent: ({ error }) => {
    return (
      <section
        data-testid="error-details"
        data-name={error.name}
        data-message={error.message}
        data-cause={String(error.cause)}
      >
        <ClientOnly>
          <span data-testid="error-hydrated" hidden />
        </ClientOnly>
        <Link to="/error-normalization" search={{ kind: 'null' }}>
          Throw null
        </Link>
      </section>
    )
  },
})
