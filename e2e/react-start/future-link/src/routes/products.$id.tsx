import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/products/$id')({
  loader: ({ params, preload }) => {
    if (!import.meta.env.SSR) {
      performance.mark(preload ? 'product:preload' : 'product:load')
    }
    return `Product ${params.id}`
  },
  component: () => <h1>{Route.useLoaderData()}</h1>,
})
