/**
 * Solid Start's default client entry, as an app without its own entry gets it:
 * the package's real path, outside the app's Vite root (a linked workspace
 * package, a pnpm store at the workspace root). Vite's dependency scan reads
 * it and the page loads its dependencies pre-bundled.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import solid from 'vite-plugin-solid'
import { expect, test } from 'vitest'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { openTestPage } from '../test-page'
import { startRuntimeLinks } from '../build-harness'
import { startPlugins } from '../start-plugins'
import { solidApp } from './hydrate-dev-edits'

const harnessDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

test('Vite dev, Solid: the default client entry is scanned and the page loads pre-bundled dependencies', async () => {
  const server = await closeAtEnd(() =>
    createDevServer({
      dir: harnessDir,
      prefix: '.start-dev-server-',
      browser: true,
      files: {
        'src/router.ts': solidApp['src/router.ts'],
        'src/routes/__root.tsx': solidApp['src/routes/__root.tsx'],
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/solid-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
      },
      symlinks: startRuntimeLinks('solid'),
      // Start's own default entries: none in the app, none from the harness
      plugins: ({ root }) => [
        startPlugins('solid', root),
        solid({ ssr: true }),
      ],
    }),
  )
  const browser = await openTestPage(server.url!)
  await browser.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  const requested = await browser.page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name).pathname),
  )

  expect(server.logs.filter((log) => log.startsWith('error:'))).toEqual([])
  expect(requested).toContain('/node_modules/.vite/deps/solid-js_web.js')
  expect(requested.filter((url) => url.includes('/solid-js/'))).toEqual([])
})
