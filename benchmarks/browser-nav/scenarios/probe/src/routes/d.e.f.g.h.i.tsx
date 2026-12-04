import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/d/e/f/g/h/i')({
  component: () => <Outlet />,
})
