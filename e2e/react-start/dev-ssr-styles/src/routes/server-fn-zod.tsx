import { createFileRoute } from '@tanstack/react-router'
import { defineServerFn } from '../server-fn'
import * as validation from '../validation'

/**
 * The validator lives in a sibling module. Compiling it has to resolve that
 * module, and its Zod dependency, through the environment's module graph; in
 * bundled dev the SSR environment has no runner lookups, so a transform request
 * is not enough and the dependency has to load through the bundler instead.
 */
const echoCount = defineServerFn()
  .validator((data: unknown) => validation.schema.parse(data))
  .handler(({ data }) => ({ count: data.count, doubled: data.count * 2 }))

export const Route = createFileRoute('/server-fn-zod')({
  loader: () => echoCount({ data: { count: '21' } }),
  component: ServerFnZod,
})

function ServerFnZod() {
  const { count, doubled } = Route.useLoaderData()
  return (
    <div>
      <h1 data-testid="server-fn-heading">Server Fn Zod</h1>
      <p data-testid="server-fn-result">{`${count}:${doubled}`}</p>
    </div>
  )
}
