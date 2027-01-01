'use client'

import * as React from 'react'

export function ByteStreamSize({
  stream,
}: {
  stream: ReadableStream<Uint8Array>
}) {
  const [result, setResult] = React.useState('reading')
  const started = React.useRef(false)

  React.useEffect(() => {
    // StrictMode runs effects twice, but a stream can be read only once.
    if (started.current) {
      return
    }
    started.current = true
    new Response(stream).arrayBuffer().then(
      (bytes) => setResult(`${bytes.byteLength} bytes`),
      (error) => setResult(String(error)),
    )
  }, [stream])

  return <p data-testid="rsc-byte-stream-size">{result}</p>
}
