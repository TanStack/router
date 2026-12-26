import { Await, ClientOnly, createFileRoute } from '@tanstack/solid-router'
import { Suspense } from 'solid-js'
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
  return (
    <div>
      <h3 data-testid="stream-heading">Stream</h3>
      <div data-testid="some-data">{loaderData().someString}</div>
      <Suspense fallback={<div>Loading...</div>}>
        <Await promise={loaderData().dataPromise}>
          {(data) => (
            // Two elements, because Solid inserts a list of nodes differently
            // from a single one.
            <>
              <RenderData id="stream" data={data} />
              <div data-testid="stream-honk">
                <ClientOnly>
                  {data.car.singleInstance.honk().message}
                </ClientOnly>
              </div>
            </>
          )}
        </Await>
      </Suspense>
    </div>
  )
}
