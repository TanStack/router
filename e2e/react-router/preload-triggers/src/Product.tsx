import { useLoaderData } from '@tanstack/react-router'

performance.mark('product:ui-import')

export function Product() {
  const product = useLoaderData({ from: '/product' })
  return <h1>{product}</h1>
}
