/**
 * SPEC J4.2 in development: a server fn no client module references is
 * answered, with one warning naming it (the build refuses it), on Vite and
 * Rsbuild dev servers.
 */
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { pluginReact } from '@rsbuild/plugin-react'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { startRsbuildStartDevServer } from '../rsbuild-dev-server'
import { rootDocument, routerFile } from './start-compose-app'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'

const files = {
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
  'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
  'src/router.ts': routerFile,
  'src/routes/__root.tsx': rootDocument(),
  'src/internal.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_INTERNAL')
`,
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { internal } from './internal'
export const greet = createServerFn().handler(async () => 'MARK_GREET:' + (await internal()))
export const internalUrl = createServerFn().handler(() => internal.url as string)
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { greet, internalUrl } from '../fns'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  const [text, setText] = useState('idle')
  const probe = async () => {
    const url = await internalUrl()
    // The public caller supplies the real request envelope; only its URL
    // changes to the internal fn's (fetch uses the public .url unchanged).
    const call = () => greet({ fetch: (_input, init) => fetch(url, init) }).then(String, String)
    setText('greet=' + (await greet()) + ' internal=' + (await call()) + ',' + (await call()))
  }
  return <button data-testid="probe" onClick={probe}>{text}</button>
}
`,
}

interface Served {
  url: string
  root: string
  diagnostics: Array<ChannelDiagnostic>
}

const servers: Record<string, () => Promise<Served>> = {
  vite: async () => {
    const server = await startDevServer({ browser: true, files })
    return {
      url: server.url!,
      root: server.root,
      diagnostics: server.diagnostics,
    }
  },
  rsbuild: async () => {
    const server = await startRsbuildStartDevServer({
      browser: true,
      config: { plugins: [pluginReact()] },
      files,
    })
    return {
      url: server.url!,
      root: server.root,
      diagnostics: server.diagnostics,
    }
  },
}

describe.each(Object.keys(servers))('%s dev', (bundler) => {
  test('a server fn no client module references answers a client call, with one warning naming it', async () => {
    const server = await servers[bundler]!()
    const page = await openTestPage(server.url)
    await page.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await page.page.locator('[data-testid=probe]').click()
    await page.waitForText(/greet=/, { selector: '[data-testid=probe]' })
    expect(await page.text('[data-testid=probe]')).toBe(
      'greet=MARK_GREET:MARK_INTERNAL internal=MARK_INTERNAL,MARK_INTERNAL',
    )
    expectDiagnostic(server.diagnostics, {
      severity: 'warning',
      file: 'src/internal.ts',
      root: server.root,
      times: 1,
    })
  })
})

/**
 * The dev lookup compiles the file a forged id names only where Vite's dev
 * server may serve it (`server.fs`); Rsbuild's resolver is a manifest, where an
 * id names no file.
 */
describe('vite dev lookup', () => {
  const forgedFiles = {
    ...files,
    'src/secret/internal.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_SECRET')
`,
    'src/other/internal.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_OTHER')
`,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { greet, internalUrl } from '../fns'
export const Route = createFileRoute('/')({ component: Page })
const decode = (text) => JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/')))
const encode = (value) => btoa(JSON.stringify(value)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')
function Page() {
  const [text, setText] = useState('idle')
  const probe = async () => {
    const url = await internalUrl()
    const id = url.split('/').pop()
    const naming = (file) => url.slice(0, -id.length) + encode({ ...decode(id), f: file })
    const call = (target) => greet({ fetch: (_input, init) => fetch(target, init) }).then(String, () => 'refused')
    setText('other=' + (await call(naming('src/other/internal.ts'))) + ' secret=' + (await call(naming('src/secret/internal.ts'))))
  }
  return <button data-testid="probe" onClick={probe}>{text}</button>
}
`,
  }

  test('an id naming a file the dev server may not serve is refused', async () => {
    const server = await startDevServer({
      browser: true,
      files: forgedFiles,
      plugins: [
        {
          name: 'deny-secret',
          config: () => ({ server: { fs: { deny: ['**/secret/**'] } } }),
        },
      ],
    })
    const page = await openTestPage(server.url!)
    await page.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await page.page.locator('[data-testid=probe]').click()
    await page.waitForText(/other=/, { selector: '[data-testid=probe]' })
    expect(await page.text('[data-testid=probe]')).toBe(
      'other=MARK_OTHER secret=refused',
    )
  })
})
