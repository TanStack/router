import { createFileRoute } from '@tanstack/react-router'
import { loadProduct } from '../loadProduct'
import { Product } from '../Product'

export const Route = createFileRoute('/product')({
  validateSearch: (search): { item?: number } =>
    typeof search.item === 'number' ? { item: search.item } : {},
  loaderDeps: ({ search }) => ({ item: search.item }),
  beforeLoad: () => {
    window.productMarks.push('product:beforeLoad')
  },
  loader: loadProduct,
  component: Product,
})
