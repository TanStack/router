/**
 * A Vite dev server restart (`r` in the terminal, or an edit of the Vite
 * config) loads the app's Vite config again, with new Start plugin
 * instances: they see the app's files as they are now.
 */
import path from 'node:path'
import { createServer } from 'vite'
import { expect, onTestFinished, test } from 'vitest'
import { appFiles, createStartApp } from './start-app'
import type { StartApp } from './start-app'
import type { ViteDevServer } from 'vite'

const timeout = 60_000

const viteConfig = `import { tanstackStart } from '@tanstack/react-start/plugin/vite'
export default { plugins: [tanstackStart()] }
`

async function startDevServer(app: StartApp) {
  // (listening, as `vite dev`: Start leaves its request handler out in
  // middleware mode)
  const server = await createServer({
    root: app.root,
    configFile: path.join(app.root, 'vite.config.ts'),
    logLevel: 'error',
    server: { port: 0 },
  })
  onTestFinished(() => server.close())
  await server.listen()
  return server
}

// Start looks up its optional entries (`src/start.ts`, `src/client.tsx`,
// `src/server.ts`) once per plugin instance. The lookup's cache was
// process-wide and kept misses, so a restart did not see an entry created
// since.
test(
  'after a dev server restart, a start entry created since is used',
  async () => {
    const app = await createStartApp(appFiles({ 'vite.config.ts': viteConfig }))
    const server = await startDevServer(app)
    const page = () => fetch(server.resolvedUrls!.local[0]!)
    expect((await page()).headers.get('x-start')).toBeNull()

    await app.write({
      'src/start.ts': `import { createMiddleware, createStart } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
const mark = createMiddleware().server(({ next }) => {
  setResponseHeader('x-start', 'MARK_START')
  return next()
})
export const startInstance = createStart(() => ({ requestMiddleware: [mark] }))
`,
    })
    await server.restart()
    expect((await page()).headers.get('x-start')).toBe('MARK_START')
  },
  timeout,
)

const serverFnFiles = appFiles({
  'vite.config.ts': viteConfig,
  'src/greeting.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(() => 'MARK_GREETING')
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { greet } from '../greeting'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <button onClick={() => greet()}>greet</button>
}
`,
})

async function getGreetId(server: ViteDevServer) {
  const url = new URL('/src/greeting.ts', server.resolvedUrls!.local[0])
  const code = await (await fetch(url)).text()
  const id = /createClientRpc\("([^"]+)"\)/.exec(code)?.[1]
  if (!id) {
    throw new Error(`no server function ID in ${code}`)
  }
  return id
}

function callServerFn(server: ViteDevServer, id: string) {
  const url = new URL(`/_serverFn/${id}`, server.resolvedUrls!.local[0])
  return fetch(url, {
    headers: { 'x-tsr-serverFn': 'true', origin: url.origin },
  })
}

// Start compiles the file of a server function it does not know yet when the
// function is called. It loaded the file in a way that skips the compiler, so
// the call failed with "Invalid server function ID".
test(
  'after a dev server restart, an open page can call its server functions',
  async () => {
    const app = await createStartApp(serverFnFiles)
    const server = await startDevServer(app)
    const id = await getGreetId(server)

    await server.restart()

    const response = await callServerFn(server, id)
    expect(await response.text()).toContain('MARK_GREETING')
    expect(response.status).toBe(200)
  },
  timeout,
)
