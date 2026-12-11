import { createFileRoute } from '@tanstack/react-router'
import { Id } from './ids'

export const Route = createFileRoute('/ids/')({
  component: () => <Id name="page" />,
})
