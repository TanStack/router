import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startRscDevServer, startRscRsbuildDevServer } from './rsc-serial'

const files = {
  'src/stream.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderToReadableStream } from '@tanstack/react-start/rsc'
import styles from './stream.module.css'
function Card() { return <div className={styles.card}>MARK_STREAM</div> }
export const render = createServerFn().handler(async () => {
  const node = <Card />
  const args = [node] as const
  const first = renderToReadableStream(node)
  const second = renderToReadableStream(...args)
  return Promise.all([new Response(first).text(), new Response(second).text()])
})
`,
  'src/stream.module.css': '.card { color: red }',
  'src/other-stream.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderToReadableStream } from '@tanstack/react-start/rsc'
function Card() { return <div>MARK_STREAM</div> }
export const renderOther = createServerFn().handler(async () => {
  const node = <Card />
  return [await new Response(renderToReadableStream(node)).text()]
})
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { render } from '../stream'
import { renderOther } from '../other-stream'
export const Route = createFileRoute('/')({
  loader: async () => [...(await render()), ...(await renderOther())],
  component: Page,
})
function Page() {
  const streams = Route.useLoaderData()
  return <div>{streams.length === 3 && streams.every((stream) => stream.includes('MARK_STREAM')) ? 'MARK_STREAMS_RENDERED' : 'MARK_MISSING'}</div>
}
`,
}

// SPEC G5, J2.19, J7.3, §5.7: a `renderToReadableStream` argument that is no
// JSX the transform can see warns once per file, naming it (two calls in one
// file, one in another); wording and channel are free. On main the transform
// skips such an argument silently, and Rsbuild's Start host drops a
// transform's warning.
for (const bundler of ['vite', 'rsbuild'] as const) {
  test(`${bundler} dev warns about the CSS limitation once per source file, naming it`, async () => {
    const server = await (
      bundler === 'vite' ? startRscDevServer : startRscRsbuildDevServer
    )({
      files,
      browser: true,
    })
    const response = await fetch(server.url!)
    expect(response.ok).toBe(true)
    expect(await response.text()).toContain('MARK_STREAMS_RENDERED')
    for (const file of ['src/stream.tsx', 'src/other-stream.tsx']) {
      expectDiagnostic(server.diagnostics, {
        severity: 'warning',
        file,
        root: server.root,
        times: 1,
      })
    }
  })
}
