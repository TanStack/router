// Start's Rsbuild dev server honours the app's `server.compress`.
import { describe, expect, test } from 'vitest'
import { pluginReact } from '@rsbuild/plugin-react'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import {
  rootDocument,
  routerFile,
  startPageEntries,
} from '../start-compose-app'
import type { RsbuildConfig } from '@rsbuild/core'

function startApp(options: { config?: RsbuildConfig } = {}) {
  return startRsbuildStartDevServer({
    browser: true,
    hmr: false,
    config: { ...options.config, plugins: [pluginReact()] },
    files: {
      ...startPageEntries,
      'src/ssr-entry.ts': `export { getRouter } from './router'`,
      'src/client-entry.ts': `export {}`,
      'src/router.ts': routerFile,
      'src/routes/__root.tsx': rootDocument(),
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  loader: () => (typeof window === 'undefined' ? 'MARK_SERVER' : 'MARK_CLIENT'),
  component: () => <p>loader ran on {Route.useLoaderData()}</p>,
})
`,
    },
  })
}

describe('Rsbuild dev server options', () => {
  // Main bug: dev compresses every response, so a streamed page arrives at its end (KNOWN-BUGS.md).
  test('without server.compress, the server-rendered page is not compressed', async () => {
    const server = await startApp()
    const response = await fetch(new URL('/', server.url), {
      headers: { 'accept-encoding': 'gzip' },
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-encoding')).toBeNull()
    expect(await response.text()).toContain('MARK_SERVER')
  })

  // Main bug: dev responses are never compressed (#8544, KNOWN-BUGS.md).
  test('server.compress true compresses the server-rendered page, whose content stays intact', async () => {
    const server = await startApp({ config: { server: { compress: true } } })
    const response = await fetch(new URL('/', server.url), {
      headers: { 'accept-encoding': 'gzip' },
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/html/)
    expect(response.headers.get('content-encoding')).toBe('gzip')
    expect(await response.text()).toContain('MARK_SERVER')
  })
})
