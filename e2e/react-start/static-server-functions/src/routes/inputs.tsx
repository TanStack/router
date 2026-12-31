import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { staticFunctionMiddleware } from '@tanstack/start-static-server-functions'

type Input =
  | string
  | number
  | bigint
  | null
  | undefined
  | Map<string, number>
  | Set<string>
  | { bigint: string }

const inputs: Array<Input> = [
  'docs/intro',
  'docs-intro',
  '',
  null,
  undefined,
  NaN,
  Infinity,
  1,
  1n,
  2n,
  { bigint: '1' },
  new Map([['a', 1]]),
  new Map([['a', 2]]),
  new Set(['a']),
  new Set(['b']),
]

const describeInput = createServerFn({ method: 'GET' })
  .middleware([staticFunctionMiddleware])
  .validator((data: Input) => data)
  .handler(({ data }) =>
    data instanceof Map || data instanceof Set
      ? JSON.stringify(Array.from(data))
      : `${typeof data} ${data}`,
  )

export const Route = createFileRoute('/inputs')({
  loader: () => Promise.all(inputs.map((data) => describeInput({ data }))),
  component: InputsComponent,
})

function InputsComponent() {
  return (
    <ul data-testid="inputs">
      {Route.useLoaderData().map((text, index) => (
        <li key={index}>{text}</li>
      ))}
    </ul>
  )
}
