import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/product')({
  loader: async () => 'Product details',
  component: Product,
})

function Product() {
  return <div>{Route.useLoaderData()}</div>
}
