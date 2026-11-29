/**
 * React's RSC CSS transform warns in development, once per file and naming the
 * module, when a `renderToReadableStream` argument is no JSX it can see (SPEC
 * G5, J2.19, J7.3, §5.7), on each host's dev server.
 */
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startRsbuildRscApp, startViteRscApp } from './rsc-warning-app'

const streamingModule = (
  name: string,
  body: string,
) => `import { createServerFn } from '@tanstack/react-start'
import { renderToReadableStream } from '@tanstack/react-start/rsc'
function Card() {
  return <div>MARK_CARD</div>
}
export const ${name} = createServerFn().handler(async () => {
${body}
})
`

const skipped = {
  identifier: {
    file: 'src/rows/identifier.tsx',
    code: streamingModule(
      'identifier',
      `  const node = <Card />
  return new Response(renderToReadableStream(node)).text()`,
    ),
  },
  spread: {
    file: 'src/rows/spread.tsx',
    code: streamingModule(
      'spread',
      `  const args = [<Card />] as const
  return new Response(renderToReadableStream(...args)).text()`,
    ),
  },
}

const files = {
  [skipped.identifier.file]: skipped.identifier.code,
  [skipped.spread.file]: skipped.spread.code,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { identifier } from '../rows/identifier'
import { spread } from '../rows/spread'
export const Route = createFileRoute('/')({
  loader: async () => [await identifier(), await spread()],
  component: Page,
})
function Page() {
  const streams = Route.useLoaderData()
  return <p>{streams.every((stream) => stream.includes('MARK_CARD')) ? 'MARK_STREAMED' : 'MARK_MISSING'}</p>
}
`,
}

const hosts = {
  'Vite dev': async () => {
    const server = await startViteRscApp(files)
    const page = await server.fetch('/')
    return { server, html: page.body }
  },
  'Rsbuild dev': async () => {
    const server = await startRsbuildRscApp(files)
    const page = await fetch(new URL('/', server.url))
    return { server, html: await page.text() }
  },
}

describe.each(Object.keys(hosts) as Array<keyof typeof hosts>)('%s', (host) => {
  // On main the transform skips such an argument silently, and Rsbuild's Start
  // host drops a transform's warning.
  test('renderToReadableStream with a variable or a spread warns once per file, naming the module', async () => {
    const { server, html } = await hosts[host]()
    expect(html).toContain('MARK_STREAMED')
    for (const { file } of Object.values(skipped)) {
      expectDiagnostic(server.diagnostics, {
        severity: 'warning',
        file,
        root: server.root,
        times: 1,
      })
    }
  })
})
