import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/rl')({
  loader: () => {
    throw redirect({ to: '/t3' })
  },
})
