/**
 * Rsbuild's server function resolver lists the server functions that only
 * the SSR build compiles, on every platform.
 */
import { execFile } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import { appFiles, buildStartApp, createStartApp } from './start-app'

const timeout = 60_000

/** What the built server of the app in `root` answers `url` with, in a Node process of its own. */
async function serverResponse(root: string, url: string) {
  const entry = pathToFileURL(path.join(root, 'dist/server/index.js'))
  const script = `const { default: server } = await import(${JSON.stringify(entry.href)})
const response = await server.fetch(new Request(${JSON.stringify(url)}))
process.stdout.write(JSON.stringify({ status: response.status, html: await response.text() }))
`
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { cwd: root },
  )
  return JSON.parse(stdout) as { status: number; html: string }
}

// The client build never references a server function that only server code
// calls, so only the SSR build registers it, after the resolver module was
// first built. The SSR build rebuilds the resolver at `finishMake`, finding
// it by its path. On Windows that path mixed separators and matched no
// module: the resolver kept its first content, and calling the function
// threw "Server function info not found".
test(
  'an Rsbuild build: a server function only server code calls runs during SSR',
  async () => {
    const app = await createStartApp(
      appFiles({
        'src/flag.ts': `import { createServerFn } from '@tanstack/react-start'
export const getFlag = createServerFn({ method: 'GET' }).handler(
  async () => 'MARK_SSR_ONLY',
)
`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getFlag } from '../flag'

const load = createIsomorphicFn()
  .server(() => getFlag())
  .client(() => Promise.resolve('client'))

export const Route = createFileRoute('/')({
  loader: () => load(),
  component: () => \`loaded: \${Route.useLoaderData()}\`,
})
`,
      }),
    )
    await buildStartApp(app, 'rsbuild')
    const response = await serverResponse(app.root, 'http://localhost/')
    expect(response.html).toContain('loaded: MARK_SSR_ONLY')
    expect(response.status).toBe(200)
  },
  timeout,
)
