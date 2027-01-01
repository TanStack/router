import { createFileRoute, useMatchRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/$')({
  loader: async ({ params }) => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    return { splat: params._splat ?? '' }
  },
  component: NotFoundPage,
})

function NotFoundPage() {
  const { splat } = Route.useLoaderData()
  const matchRoute = useMatchRoute()
  const is404 = Boolean(matchRoute({ to: '/$', params: { _splat: '404' } }))

  return (
    <main>
      <h1>Page not found</h1>
      <p data-testid="splat">{splat}</p>
      <p data-testid="is-404">{String(is404)}</p>
    </main>
  )
}
