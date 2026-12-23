import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/products/')({
  component: () => (
    <main>
      <h1 id="featured">Featured products</h1>
      <ClientOnly>
        <span data-testid="catalog-hydrated" hidden />
      </ClientOnly>
    </main>
  ),
})
