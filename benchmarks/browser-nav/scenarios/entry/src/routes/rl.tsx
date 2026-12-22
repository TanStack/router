import { createFileRoute, redirect } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'

export const Route = createFileRoute('/rl')({
  loader: () => {
    bench.loader()
    throw redirect({ to: '/t3' })
  },
})
