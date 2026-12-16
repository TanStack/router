import { createFileRoute } from '@tanstack/react-router'
import { loadFeatured } from '../loadFeatured'

export const Route = createFileRoute('/featured')({
  loader: loadFeatured,
  component: () => <h1>Featured product</h1>,
})
