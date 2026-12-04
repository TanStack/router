/**
 * Vite dev cold start: what Start's compiler resolves to read an import is
 * no import of the page. A package that only server code of `src/start.ts`
 * uses (a request middleware's `.server()`) is not discovered as a client
 * dependency, so the optimizer doesn't re-bundle and reload the first page
 * for it. A package the page does import is still optimized when the
 * browser asks for it.
 */
import { describe, expect, test } from 'vitest'
import { startDevServer } from '../dev-server'
import { openTestPage } from '../test-page'
import { reactApp, reactOptimizeDeps } from './hydrate-dev-edits'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

const pkg = (name: string) => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({
    name,
    type: 'module',
    main: './index.js',
  }),
  [`node_modules/${name}/index.js`]: `export const mark = () => 'MARK_${name}'\n`,
})

/** The packages the client's optimizer bundled or discovered. */
function clientDeps(server: DevServer): Array<string> {
  const { optimized, discovered } =
    server.vite.environments.client.depsOptimizer!.metadata
  return [...Object.keys(optimized), ...Object.keys(discovered)]
}

const startFile = `import { mark } from 'server-timing-lib'
import { createMiddleware, createStart } from '@tanstack/react-start'
const timing = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  const res = await next()
  ;(globalThis as any).__timing = mark()
  return res
})
export const startInstance = createStart(() => ({ requestMiddleware: [timing] }))
`

const indexRoute = `import { createFileRoute } from '@tanstack/react-router'
import { mark } from 'page-lib'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  return <p data-testid="label">{mark()}</p>
}
`

describe('Vite dev: the optimizer and what the compiler reads', () => {
  test('a package only a request middleware’s .server() uses is no client dependency: the page loads once', async () => {
    const server = await startDevServer({
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      files: {
        ...reactApp,
        ...pkg('server-timing-lib'),
        ...pkg('page-lib'),
        'src/start.ts': startFile,
        'src/routes/index.tsx': indexRoute,
      },
    })
    const page = await openTestPage(server.url!)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await page.waitForText('MARK_page-lib', {
      selector: '[data-testid=label]',
    })
    await server.idle()
    // what the page imports is optimized when the browser asks for it
    expect(clientDeps(server)).toContain('page-lib')
    expect(clientDeps(server)).not.toContain('server-timing-lib')
    expect(
      server.hmr.filter(
        (message) =>
          message.environment === 'client' && message.type === 'full-reload',
      ),
      'the optimizer reloaded the page',
    ).toEqual([])
    expect(page.loads()).toBe(1)
  })
})
