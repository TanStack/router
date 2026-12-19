import { createFileRoute } from '@tanstack/react-router'
import { loadFeatured } from '../loadFeatured'

export const Route = createFileRoute('/featured')({
  beforeLoad: ({ preload }) => {
    window.productMarks.push(
      preload ? 'product:featured-preload' : 'product:featured-navigation',
    )
  },
  loader: loadFeatured,
  component: () => <h1>Featured product</h1>,
})
