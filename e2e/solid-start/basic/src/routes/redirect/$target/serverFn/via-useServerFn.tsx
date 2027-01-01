import { ClientOnly, createFileRoute } from '@tanstack/solid-router'
import { RedirectOnClick } from '~/components/RedirectOnClick'

export const Route = createFileRoute(
  '/redirect/$target/serverFn/via-useServerFn',
)({
  component: () => {
    const params = Route.useParams()
    const search = Route.useSearch()
    return (
      <>
        <RedirectOnClick
          target={params().target}
          reloadDocument={search().reloadDocument}
          externalHost={search().externalHost}
        />
        <ClientOnly>
          <span data-testid="use-server-fn-hydrated" hidden />
        </ClientOnly>
      </>
    )
  },
})
