import { ClientOnly, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/')({
  component: () => (
    <main>
      <ClientOnly>
        <span data-testid="home-hydrated" hidden />
      </ClientOnly>
      Home page
    </main>
  ),
})
