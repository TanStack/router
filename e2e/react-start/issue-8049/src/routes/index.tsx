import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: () => (
    <main data-state="home">
      <ClientOnly>
        <span data-testid="home-hydrated" hidden />
      </ClientOnly>
      Home Page
    </main>
  ),
})
