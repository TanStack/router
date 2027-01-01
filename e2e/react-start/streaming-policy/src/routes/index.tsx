import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: () => (
    <>
      <h1>Home</h1>
      <ClientOnly>
        <span data-testid="route-hydrated" hidden />
      </ClientOnly>
    </>
  ),
})
