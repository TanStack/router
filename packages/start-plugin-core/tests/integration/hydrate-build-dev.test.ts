import { writeFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { describe, expect, test } from 'vitest'
import { servedDirectories } from '@tanstack/compiler-test-utils/app-directory'
import { setNodeEnv } from '@tanstack/compiler-test-utils/build-harness'
import { closeViteServer } from '@tanstack/compiler-test-utils/dev-server'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { openTestPage } from '../test-page'

import { startPlugin } from '../dev-server'
import {
  clientFixturePlugin,
  startBrowserStartDevServer,
} from './importProtection/client-pages'

describe('Vite dev server', () => {
  const page = (
    text: string,
  ) => `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
export function Page() {
  return <Hydrate when={load()}><p>${text}</p></Hydrate>
}
`

  const main = (before = '') => `import { createRoot } from 'react-dom/client'
${before}const { Page } = await import('./page')
createRoot(document.getElementById('root')!).render(<Page />)
`

  // A page may request a chunk before its parent module was compiled in this
  // dev session (a reload after a server restart), and an edit of the file must
  // reach its chunks.
  test('client: a chunk requested before its parent module renders the children, and an edit reaches it', async () => {
    const optimizeDeps = {
      include: [
        'react',
        'react/jsx-dev-runtime',
        'react-dom',
        'react-dom/client',
        '@tanstack/react-router',
      ],
    }
    const server = await startBrowserStartDevServer({
      config: { optimizeDeps },
      plugins: [react()],
      files: { 'src/page.tsx': page('MARK_OLD'), 'src/main.tsx': main() },
    })
    const pageUrl = new URL('/__ip-fixture.html', server.url)
    pageUrl.searchParams.set('entry', '/src/main.tsx')

    const first = await openTestPage(pageUrl.href)
    await first.waitForText('MARK_OLD', { selector: '#root' })
    const childRequests = await first.page.evaluate<
      Array<string>
    >(`(async () => {
  const urls = [...new Set(performance.getEntriesByType('resource')
    .map((entry) => entry.name)
    .filter((url) => url.startsWith(location.origin + '/')))]
  const holding = []
  for (const url of urls) {
    const code = await (await fetch(url)).text()
    if (code.includes('MARK_OLD')) {
      holding.push(url.slice(location.origin.length))
    }
  }
  return holding
})()`)
    await first.close()
    expect(childRequests).not.toEqual([])

    await writeFile(
      server.file('src/main.tsx'),
      main(
        childRequests
          .map(
            (url) =>
              `await import(/* @vite-ignore */ ${JSON.stringify(url)})\n`,
          )
          .join(''),
      ),
    )
    await server.stop()
    setNodeEnv('development')
    const restarted = await closeAtEnd(
      async () =>
        createServer({
          root: server.root,
          configFile: false,
          logLevel: 'error',
          server: {
            host: '127.0.0.1',
            port: 0,
            fs: { allow: await servedDirectories(server.root) },
          },
          optimizeDeps,
          plugins: [startPlugin(server.root, {}), clientFixturePlugin, react()],
        }),
      closeViteServer,
    )
    await restarted.listen()
    const restartedUrl = new URL(
      '/__ip-fixture.html',
      restarted.resolvedUrls!.local[0],
    )
    restartedUrl.searchParams.set('entry', '/src/main.tsx')
    const browser = await openTestPage(restartedUrl.href)
    await browser.waitForText('MARK_OLD', { selector: '#root' })

    await writeFile(server.file('src/page.tsx'), page('MARK_NEW'))

    await browser.waitForText('MARK_NEW', { selector: '#root' })
    expect(browser.errors).toEqual([])
  })
})
