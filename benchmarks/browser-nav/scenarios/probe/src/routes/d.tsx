import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/d')({
  component: () => <Outlet />,
})
