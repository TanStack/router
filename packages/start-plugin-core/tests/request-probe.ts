/** The probe route of harness apps: runs a test's server code inside a real request through Start's server entry. */

export const probeRoutePath = '/harness-probe'

export const probeRouteFile = 'src/routes/harness-probe.ts'

const probesKey = 'tanstack.start-harness.probes'

/** `GET` runs the callback `run` names with `context`, after `prelude`. */
export function probeRoute(
  router: string,
  options: { prelude?: string; context?: string } = {},
): string {
  return `import { createFileRoute } from '${router}'
${options.prelude ?? ''}type Probe = (context?: unknown) => Promise<void>
export const Route = createFileRoute('${probeRoutePath}')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const run = new URL(request.url).searchParams.get('run') ?? ''
        const probes = (globalThis as unknown as Record<symbol, Map<string, Probe> | undefined>)[
          Symbol.for(${JSON.stringify(probesKey)})
        ]
        const probe = probes?.get(run)
        if (!probe) {
          return new Response('no probe ' + run, { status: 404 })
        }
        await probe(${options.context ?? ''})
        return new Response('ok')
      },
    },
  },
})
`
}

export const routerFile = (router: string) =>
  `import { createRouter } from '${router}'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`

export const rootRouteFile = (router: string) =>
  `import { createRootRoute } from '${router}'
export const Route = createRootRoute()
`

/** `src/routes/__root.tsx` of a React app that renders its own document. */
export const documentRootFile = `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
`

export const requestFiles = (router: string): Record<string, string> => ({
  'src/router.ts': routerFile(router),
  'src/routes/__root.tsx': rootRouteFile(router),
  [probeRouteFile]: probeRoute(router),
})

/** Runs `run` in a probe request `send` sends; fails when the request did not run it. Self-contained (child process). */
export async function inProbeRequest<T>(
  send: (path: string) => Promise<Response>,
  run: (context?: any) => T | Promise<T>,
): Promise<T> {
  const probes = ((globalThis as Record<symbol, unknown>)[
    Symbol.for('tanstack.start-harness.probes')
  ] ??= new Map()) as Map<string, (context?: unknown) => Promise<void>>
  const token = Math.random().toString(36).slice(2)
  let outcome: { value: T } | { error: unknown } | undefined
  probes.set(token, async (context) => {
    try {
      outcome = { value: await run(context) }
    } catch (error) {
      outcome = { error }
    }
  })
  try {
    const response = await send(`/harness-probe?run=${token}`)
    const body = await response.text()
    if (!outcome) {
      throw new Error(
        `the probe request did not run (${response.status}): ${body}`,
      )
    }
  } finally {
    probes.delete(token)
  }
  if ('error' in outcome) {
    throw outcome.error
  }
  return outcome.value
}
