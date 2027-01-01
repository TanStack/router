import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: () => (
    <Link to="/records/$slug" params={{ slug: 'record-0' }}>
      First record
    </Link>
  ),
})
