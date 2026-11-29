/**
 * A production build of a React Start app with RSC enabled on Vite whose
 * server fn handler imports a debug server fn in development only; the
 * debug module imports a package with a `development` export only.
 */
import { expect, test } from 'vitest'
import { startRscPreviewServer } from './rsc-serial'

const files = {
  'node_modules/dev-only-adapter/package.json': JSON.stringify({
    name: 'dev-only-adapter',
    type: 'module',
    exports: {
      '.': { types: './index.d.ts', development: './index.js' },
    },
  }),
  'node_modules/dev-only-adapter/index.js': `export const label = 'MARK_DEV_ADAPTER'\n`,
  'node_modules/dev-only-adapter/index.d.ts': `export declare const label: string\n`,
  'src/handler-import/debug.ts': `import { createServerFn } from '@tanstack/react-start'
import { label } from 'dev-only-adapter'
export const handlerDebug = createServerFn().handler(() => label)
`,
  'src/handler-import/page.ts': `import { createServerFn } from '@tanstack/react-start'
export const getHandlerImport = createServerFn().handler(async () => {
  if (import.meta.env.DEV) {
    const { handlerDebug } = await import('./debug')
    await handlerDebug()
  }
  return 'MARK_HANDLER'
})
`,
  'src/routes/handler-import.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getHandlerImport } from '../handler-import/page'
export const Route = createFileRoute('/handler-import')({
  loader: () => getHandlerImport(),
  component: Page,
})
function Page() {
  return <main data-testid="handler">{Route.useLoaderData()}</main>
}
`,
}

// Known bug (KNOWN-BUGS, "Vite RSC build: a server fn a handler imports in a
// development-only branch breaks the build"; main builds it, sysreview
// u9#1). SPEC J4.2, G1: code only development reaches adds no production
// dependency. Bug: the provider's reach walk follows a handler's `import()`
// (its live calls need a manifest entry) and cannot tell a dead branch, so
// it compiles the debug module into the provider, whose build cannot
// resolve the package. Impact: the build fails. Fix: the walk follows only
// the `import()`s the bundler keeps.
test.fails(
  "a server fn only a handler's development branch imports adds no production dependency",
  async () => {
    const server = await startRscPreviewServer({
      files,
      config: { build: { minify: false } },
    })
    const response = await fetch(new URL('/handler-import', server.url))
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('MARK_HANDLER')
  },
)
