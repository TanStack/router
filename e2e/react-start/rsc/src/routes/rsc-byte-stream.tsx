import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ByteStreamSize } from '~/utils/ByteStreamSize'
import { pageStyles } from '~/utils/styles'

const getByteStreamServerComponent = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { body } = new Response('x'.repeat(20_000))

  return renderServerComponent(<ByteStreamSize stream={body!} />)
})

export const Route = createFileRoute('/rsc-byte-stream')({
  loader: () => getByteStreamServerComponent(),
  component: RscByteStreamComponent,
})

function RscByteStreamComponent() {
  const ServerComponent = Route.useLoaderData()

  return (
    <div style={pageStyles.container}>
      <h1 data-testid="rsc-byte-stream-title" style={pageStyles.title}>
        RSC Byte Stream
      </h1>
      <p style={pageStyles.description}>
        A server component passes a response body to a client component, which
        reads all of its bytes.
      </p>
      {ServerComponent}
    </div>
  )
}
