import { Suspense, useEffect, useState } from 'react'
import { Await, createFileRoute } from '@tanstack/react-router'
import {
  deferredDataMessage,
  delay,
  makeDeferredMessage,
} from '../../../../streaming-ssr-fixtures'
import type { DeferredMessage } from '../../../../streaming-ssr-fixtures'

export const Route = createFileRoute('/inert-scripts/$element')({
  loader: () => ({
    clientData: makeDeferredMessage(deferredDataMessage, 100),
    first: delay(200),
    second: delay(300),
  }),
  component: InertScripts,
})

function InertScripts() {
  const { clientData, first, second } = Route.useLoaderData()
  const Element = Route.useParams().element as 'template' | 'noscript'

  return (
    <div style={{ padding: '20px' }}>
      <h2>Inert Scripts Test</h2>
      <ClientData promise={clientData} />
      {/* With two pending children, React streams the open boundary first. The
          data is then ready before the script below reaches the page. */}
      <Suspense fallback={<p>Loading...</p>}>
        <Await
          promise={first}
          children={() => (
            <Element
              dangerouslySetInnerHTML={{
                __html: '<script>throw new Error("must not run")</script>',
              }}
            />
          )}
        />
        <Await
          promise={second}
          children={() => <p data-testid="streamed-content">Streamed</p>}
        />
      </Suspense>
    </div>
  )
}

function ClientData({ promise }: { promise: Promise<DeferredMessage> }) {
  const [text, setText] = useState('pending')

  useEffect(() => {
    promise.then((data) => setText(`${data.message} (source: ${data.source})`))
  }, [promise])

  return <p data-testid="client-data">{text}</p>
}
