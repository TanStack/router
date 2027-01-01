import { Link, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/methods/')({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div class="p-8">
      <ul class="list-disc p-4">
        <li>
          <Link from={Route.fullPath} to="./only-any">
            Server Route only has ANY handler
          </Link>
        </li>
      </ul>
    </div>
  )
}
