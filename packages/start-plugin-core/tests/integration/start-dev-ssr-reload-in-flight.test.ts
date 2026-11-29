/**
 * A Start dev server serves requests that overlap an SSR reload: one still
 * evaluating at the reload and one after it both render the page. Known bug
 * upstream (Vite's module runner 8.3.4 to 8.3.7): a `full-reload` mixes module
 * generations in a request in flight, giving its routes an uninitialised parent
 * (a 404).
 */
import { describe, expect, test } from 'vitest'
import { startDevServer } from '../dev-server'

interface Gate {
  open: Promise<void>
  release: () => void
  evaluations: number
  reloads: number
}
const gateKey = 'tanstack.start-harness.reload-gate'
const gateExpression = `(globalThis as any)[Symbol.for(${JSON.stringify(gateKey)})]`

const files = {
  'harness/server-entry.ts': `import handler from '@tanstack/react-start/server-entry'
import { tag } from './tag'
if (import.meta.hot) {
  import.meta.hot.on('vite:beforeFullReload', () => {
    const gate = ${gateExpression}
    if (gate) gate.reloads++
  })
}
export default { fetch: (request: Request) => (void tag, handler.fetch(request)) }
`,
  'harness/tag.ts': `export const tag = 'v1'\n`,
  'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: () => (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
})
`,
  'src/routes/l.tsx': `import { Outlet, createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/l')({ component: () => <main><Outlet /></main> })
`,
  'src/routes/l/b.tsx': `import { createFileRoute } from '@tanstack/react-router'
const gate = ${gateExpression}
if (gate) {
  gate.evaluations++
  await gate.open
}
export const Route = createFileRoute('/l/b')({ component: () => <p>MARK_B</p> })
`,
  'src/routes/l/c.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/l/c')({ component: () => <p>MARK_C</p> })
`,
}

async function within(ms: number, done: () => boolean): Promise<boolean> {
  const deadline = Date.now() + ms
  while (!done()) {
    if (Date.now() > deadline) {
      return false
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  return true
}

async function overlappingRequests({ reload }: { reload: boolean }) {
  let release!: () => void
  const gate: Gate = {
    open: new Promise<void>((resolve) => (release = resolve)),
    release: () => release(),
    evaluations: 0,
    reloads: 0,
  }
  const globals = globalThis as unknown as Record<symbol, Gate | undefined>
  globals[Symbol.for(gateKey)] = gate
  try {
    const server = await startDevServer({ listen: true, files })
    const first = server.fetch('/l/c')
    expect(await within(10_000, () => gate.evaluations > 0)).toBe(true)

    if (reload) {
      await server.edit({ 'harness/tag.ts': `export const tag = 'v2'\n` })
      expect(await within(10_000, () => gate.reloads > 0)).toBe(true)
    }

    const second = server.fetch('/l/c')
    if (reload) {
      await within(2_000, () => gate.evaluations > 1)
    }
    gate.release()

    const pages = await Promise.all([first, second])
    expect(
      pages.map(({ status, body }) => ({
        status,
        rendered: body.includes('MARK_C'),
      })),
    ).toEqual([
      { status: 200, rendered: true },
      { status: 200, rendered: true },
    ])
  } finally {
    gate.release()
    delete globals[Symbol.for(gateKey)]
  }
}

describe('Vite dev: requests that overlap an SSR reload', () => {
  test.fails(
    'the request in flight and a request after the reload both render the page',
    () => overlappingRequests({ reload: true }),
  )

  test('two overlapping requests both render the page', () =>
    overlappingRequests({ reload: false }))
})
