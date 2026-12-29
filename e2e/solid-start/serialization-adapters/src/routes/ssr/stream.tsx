import { createFileRoute } from '@tanstack/solid-router'
import { Show, createSignal, onMount } from 'solid-js'
import { RenderData, makeData } from '~/data'

export const Route = createFileRoute('/ssr/stream')({
  loader: () => {
    const dataPromise = new Promise<ReturnType<typeof makeData>>((r) =>
      setTimeout(() => r(makeData()), 1000),
    )
    return {
      someString: 'hello world',
      dataPromise,
    }
  },

  errorComponent: (e) => <div>{e.error.message} </div>,
  component: RouteComponent,
})

function RouteComponent() {
  const loaderData = Route.useLoaderData()
  const [data, setData] = createSignal<ReturnType<typeof makeData>>()

  // Not `Await`: Solid would send the value a second time, in a script that
  // runs before the serialization adapters are registered (#8104).
  onMount(async () => setData(await loaderData().dataPromise))

  return (
    <div>
      <h3 data-testid="stream-heading">Stream</h3>
      <div data-testid="some-data">{loaderData().someString}</div>
      <Show when={data()} fallback={<div>Loading...</div>}>
        {(data) => <RenderData id="stream" data={data()} />}
      </Show>
    </div>
  )
}
