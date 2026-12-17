import { createFileRoute } from '@tanstack/solid-router'
import { CustomError } from '~/CustomError'
import { RenderNestedData, makeNested } from '~/data'

export const Route = createFileRoute('/ssr/nested')({
  beforeLoad: () => {
    return { nested: makeNested() }
  },
  loader: ({ context, location }) => {
    if (import.meta.env.SSR && location.searchStr === '?fail=1') {
      throw new CustomError('failed', { foo: 'loader', bar: 42n })
    }
    return context
  },
  component: () => {
    const loaderData = Route.useLoaderData()
    return <RenderNestedData nested={loaderData().nested} />
  },
})
