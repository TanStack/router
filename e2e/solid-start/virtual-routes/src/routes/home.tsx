import { ClientOnly, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <div class="p-2">
      <h3>Welcome Home!</h3>
      <ClientOnly>
        <span data-testid="home-hydrated" hidden />
      </ClientOnly>
    </div>
  )
}
