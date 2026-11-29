/**
 * A server fn created at module load but not as a top-level declarator's
 * value, in a route file with a separate provider: its handler runs in the
 * provider, and nothing reads an uninitialised binding while modules load.
 */
import { aroundAll, describe, test } from 'vitest'
import { openRscBuild, waitForHydration } from './rsc-app'
import { openRscPage } from './rsc-serial'
import type { RscPreviewServer } from './rsc-app'

const page = (fn: string) => `export const Route = createFileRoute(ROUTE)({
  component: Page,
})
function Page() {
  const [called, setCalled] = useState('')
  const fn = ${fn}
  return (
    <main>
      <p data-testid="label">MARK_PAGE</p>
      <p data-testid="called">called {called}</p>
      <button
        data-testid="call"
        onClick={() =>
          fn().then(setCalled, (e: Error) => setCalled(String(e?.message)))
        }
      >
        call
      </button>
    </main>
  )
}
`
const head = `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useState } from 'react'
`
const route = (name: string, source: string, fn: string) => ({
  [`src/routes/${name}.tsx`]: `${head}${source}${page(fn).replace('ROUTE', `'/${name}'`)}`,
})
const label = `static label = ['MARK', 'HANDLER'].join('_')`

const files = {
  ...route(
    'static-fn',
    `export class K {
  ${label}
  static fn = createServerFn().handler(async () => K.label)
}
`,
    'K.fn',
  ),
  // a chain right after the declaration it reads outside its handler
  ...route(
    'after-declaration',
    `import { createMiddleware } from '@tanstack/react-start'
const registry = {
  fns: [] as Array<() => Promise<string>>,
  add(fn: () => Promise<string>) {
    registry.fns.push(fn)
  },
}
const auth = createMiddleware({ type: 'function' }).server(({ next }) => next())
registry.add(createServerFn().middleware([auth]).handler(async () => 'MARK_HANDLER'))
`,
    'registry.fns[0]!',
  ),
}

describe.each(['vite', 'rsbuild'] as const)('a %s build', (bundler) => {
  let server: RscPreviewServer

  aroundAll(async (runSuite) => {
    server = await openRscBuild({
      bundler,
      files,
    })
    try {
      await runSuite()
    } finally {
      await server.close()
    }
  })

  test.for(Object.keys(files).map((f) => f.replace(/.*\/|\.tsx/g, '')))(
    '/%s renders and its server fn answers the browser',
    async (name) => {
      const opened = await openRscPage(server, `/${name}`)
      await opened
        .locator('[data-testid=label]', { hasText: /MARK_PAGE/ })
        .waitFor()
      await waitForHydration(opened)
      await opened.locator('[data-testid=call]').click()
      await opened
        .locator('[data-testid=called]', { hasText: /called MARK_HANDLER/ })
        .waitFor()
    },
  )
})
