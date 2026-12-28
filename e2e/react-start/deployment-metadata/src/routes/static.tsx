import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { staticFunctionMiddleware } from '@tanstack/start-static-server-functions'

const readStaticMessage = createServerFn({ method: 'GET' })
  .middleware([staticFunctionMiddleware])
  .handler(() => 'static result')

export const Route = createFileRoute('/static')({
  loader: () => readStaticMessage(),
  component: Static,
})

function Static() {
  return <p data-testid="static-result">{Route.useLoaderData()}</p>
}
