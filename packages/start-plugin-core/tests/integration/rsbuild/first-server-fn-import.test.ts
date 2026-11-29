// Rsbuild dev: an edit adding a code-split route's first server fn shows on the
// open page as a hot update (SPEC J3.1, J3.3, G10; web-infra-dev/rspack#11324,
// fixed in Rspack 2.3.2: the new async chunk loads before the accept callbacks).
import { describe, expect, test } from 'vitest'
import { pluginReact } from '@rsbuild/plugin-react'
import { openTestPage } from '../../test-page'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import { reactApp } from '../hydrate-dev-edits'
import { loaderRoute } from '../route-edits-after-tree-rebuild'

const serverFnInLoader = (
  token: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
const getToken = createServerFn().handler(() => '${token}')
export const Route = createFileRoute('/with-loader')({
  loader: async () => ({ probe: await getToken() }),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p data-probe="loader">{data.probe}</p>
}
`

const serverFnInComponent = (
  token: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useEffect, useState } from 'react'
const getToken = createServerFn().handler(() => '${token}')
export const Route = createFileRoute('/with-loader')({
  loader: async () => ({ probe: '${token}' }),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  const [token, setToken] = useState('')
  useEffect(() => {
    getToken().then(setToken)
  }, [])
  return (
    <div>
      <p data-probe="loader">{data.probe}</p>
      <p data-probe="server-fn">{token}</p>
    </div>
  )
}
`

const warmup = `import { createServerFn } from '@tanstack/react-start'
export const ping = createServerFn().handler(() => 'pong')
`

/** `warm`: the client entry already imports a server fn. */
async function editInFirstServerFn(options: {
  target: 'loader' | 'component'
  warm?: boolean
}) {
  const server = await startRsbuildStartDevServer({
    hmr: true,
    browser: true,
    config: { tools: { htmlPlugin: false }, plugins: [pluginReact()] },
    files: {
      ...reactApp,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>index</p> })
`,
      'src/routes/with-loader.tsx': loaderRoute('probe-v0'),
      ...(options.warm && {
        'src/warmup.ts': warmup,
        'harness/client-entry.ts': `import '../src/warmup'\n${reactApp['harness/client-entry.ts']}`,
      }),
    },
  })
  expect(reportedErrors(server)).toEqual([])
  const page = await openTestPage(`${server.url}/with-loader`)
  await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  await page.waitForText('probe-v0', { selector: '[data-probe=loader]' })

  const route =
    options.target === 'loader' ? serverFnInLoader : serverFnInComponent
  await server.edit({ 'src/routes/with-loader.tsx': route('probe-v1') })
  expect(reportedErrors(server)).toEqual([])
  const shows =
    options.target === 'loader'
      ? '[data-probe=loader]'
      : '[data-probe=server-fn]'
  await page.waitForText('probe-v1', { selector: shows, timeout: 20_000 })
  expect(page.errors).toEqual([])
  expect(page.loads()).toBe(1)
}

describe('Rsbuild dev: a route module gains its first server fn', () => {
  test('an edit that adds a server fn to the loader shows its result on the open page', () =>
    editInFirstServerFn({ target: 'loader' }))

  test('an edit that adds a server fn to the component shows its result on the open page', () =>
    editInFirstServerFn({ target: 'component' }))

  test('the component edit shows when the client entry already imports a server fn', () =>
    editInFirstServerFn({ target: 'component', warm: true }))
})
