import { useLoaderData } from '@tanstack/react-router'

window.productMarks.push('product:ui-import')

export function Product() {
  const product = useLoaderData({ from: '/product' })
  return <h1>{product}</h1>
}
