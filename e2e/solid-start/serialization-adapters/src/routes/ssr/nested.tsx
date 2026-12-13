import { createFileRoute } from '@tanstack/solid-router'
import { createResource, createSignal } from 'solid-js'
import { CustomError } from '~/CustomError'
import { RenderNestedData, makeNested } from '~/data'

export const Route = createFileRoute('/ssr/nested')({
  beforeLoad: () => {
    return { nested: makeNested() }
  },
  loader: ({ context, location }) => {
    switch (location.searchStr) {
      case '?failure=render':
        throw new Error('failed')
      case '?failure=custom':
        throw new CustomError('failed', { foo: 'loader', bar: 42n })
      case '?failure=dom':
        throw new DOMException('failed', 'TimeoutError')
      case '?failure=plain':
        throw new Error('failed', { cause: { code: 'plain' } })
    }
    return context
  },
  component: () => {
    const loaderData = Route.useLoaderData()
    const [type, setType] = createSignal('')
    createResource(
      async () => ({ result: new TypeError('bad input') }),
      {
        deferStream: true,
        onHydrated: (_, { value }) =>
          setType(value?.result instanceof TypeError ? 'TypeError' : 'wrong type'),
      },
    )
    return (
      <>
        <RenderNestedData nested={loaderData().nested} />
        <div data-testid="resource-type">{type()}</div>
      </>
    )
  },
})
