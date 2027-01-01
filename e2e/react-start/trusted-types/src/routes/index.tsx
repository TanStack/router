import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <>
      <h1>Trusted Types Test</h1>
      <ClientOnly>
        <span data-testid="home-hydrated" hidden />
      </ClientOnly>
    </>
  )
}
