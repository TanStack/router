import { createFileRoute } from '@tanstack/react-router'
import { loadProduct } from '../loadProduct'
import { Product } from '../Product'

export const Route = createFileRoute('/product')({
  beforeLoad: () => {
    performance.mark('product:beforeLoad')
  },
  loader: loadProduct,
  component: Product,
})
