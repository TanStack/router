import type { Page } from '@tanstack/compiler-test-utils/test'

/**
 * A dependency whose entry differs by export condition: the environment a
 * handler runs in shows in what it imports.
 */
export const envMarkerPackage = {
  'node_modules/env-marker/package.json': JSON.stringify({
    name: 'env-marker',
    type: 'module',
    exports: {
      '.': {
        'react-server': './react-server.js',
        browser: './browser.js',
        default: './default.js',
      },
    },
  }),
  // Counts its initialisations (all environments of a Vite dev server run
  // in the test process).
  'node_modules/env-marker/react-server.js': `globalThis.__envMarkerInits = (globalThis.__envMarkerInits ?? 0) + 1
export const where = () => 'MARK_REACT_SERVER:' + globalThis.__envMarkerInits
`,
  'node_modules/env-marker/browser.js': `export const where = () => 'MARK_BROWSER'\n`,
  'node_modules/env-marker/default.js': `export const where = () => 'MARK_DEFAULT'\n`,
}

/**
 * `envMarkerPackage`, a server fn returning its `where()` and `/env`, whose
 * loader shows SSR's own `where()` and the server fn's (`label`), and whose
 * buttons show the server fn's answer to the browser (`call`, `called`) and
 * the browser's own `where()` (`where`, `browser`).
 */
export const envMarkerFiles = {
  ...envMarkerPackage,
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { where } from 'env-marker'
export const greet = createServerFn().handler(() => where())
`,
  'src/routes/env.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { where } from 'env-marker'
import { greet } from '../fns'
export const Route = createFileRoute('/env')({
  loader: async () => ({ own: where(), provider: await greet() }),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  const [called, setCalled] = useState('')
  const [browser, setBrowser] = useState('')
  return (
    <main>
      <p data-testid="label">ssr {data.own} provider {data.provider}</p>
      <p data-testid="called">called {called}</p>
      <p data-testid="browser">browser {browser}</p>
      <button data-testid="call" onClick={() => greet().then(setCalled)}>call</button>
      <button data-testid="where" onClick={() => setBrowser(where())}>where</button>
    </main>
  )
}
`,
}

/** Clicks the page's call button and waits for the answer. */
export async function callFromPage(browser: Page, expected: RegExp) {
  await browser.locator('[data-testid=call]').click()
  await browser.locator('[data-testid=called]', { hasText: expected }).waitFor()
}
