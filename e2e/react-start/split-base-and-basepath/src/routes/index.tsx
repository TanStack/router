import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <div>
      <h1 data-testid="home-heading">Welcome Home</h1>
      <ClientOnly>
        <span data-testid="home-hydrated" hidden />
      </ClientOnly>
      <p data-testid="home-content">
        This page tests that split base and basepath work correctly.
      </p>
    </div>
  )
}
