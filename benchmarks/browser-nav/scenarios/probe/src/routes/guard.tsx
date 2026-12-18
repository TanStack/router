import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/guard')({
  // An auth-style guard: 50 ms, like a session check.
  beforeLoad: () =>
    new Promise<{ user: string }>((resolve) =>
      setTimeout(() => resolve({ user: 'u' }), 50),
    ),
  component: () => <Outlet />,
})
