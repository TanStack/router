import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/rb')({
  beforeLoad: () => {
    throw redirect({ to: '/t2' })
  },
})
