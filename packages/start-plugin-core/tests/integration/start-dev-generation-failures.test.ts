/**
 * Start on Vite dev with routes never generated: a route module fails with the
 * generator's error of the moment (SPEC R86), and compiles once the routes are
 * generated.
 */
import { expect, test } from 'vitest'
import { mentionsFile } from '@tanstack/compiler-test-utils/diagnostics'
import { startDevServer } from '../dev-server'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

const route = (id: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${id}')({})
`

async function requestError(server: DevServer, url: string) {
  try {
    await server.vite.environments.client.transformRequest(url)
    return undefined
  } catch (error) {
    return String((error as { message?: unknown }).message ?? error)
  }
}

test('a second cold generation failure is the next error of a route module, and generated routes compile it', async () => {
  const server = await startDevServer({
    files: {
      'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
      'src/routes/index.tsx': route('/'),
      'src/routes/about.tsx': route('/about'),
      'src/routes/a.tsx': route('/a'),
      'src/routes/_l.tsx': route('/_l'),
      'src/routes/_l/a.tsx': route('/_l/a'),
    },
  })
  const url = '/src/routes/about.tsx'
  const names = (error: string | undefined, file: string) =>
    error !== undefined &&
    mentionsFile(error, server.file(file), { root: server.root })

  const first = await requestError(server, url)
  expect(names(first, 'src/routes/_l/a.tsx')).toBe(true)

  await server.write({
    'src/routes/b.tsx': route('/b'),
    'src/routes/_m.tsx': route('/_m'),
    'src/routes/_m/b.tsx': route('/_m/b'),
  })
  await expect
    .poll(
      async () => names(await requestError(server, url), 'src/routes/_m/b.tsx'),
      { timeout: 10_000 },
    )
    .toBe(true)
  await server.write({ 'src/routes/_l/a.tsx': null })
  await expect
    .poll(
      async () =>
        !names(await requestError(server, url), 'src/routes/_l/a.tsx'),
      { timeout: 10_000 },
    )
    .toBe(true)
  expect(names(await requestError(server, url), 'src/routes/_m/b.tsx')).toBe(
    true,
  )

  await server.write({ 'src/routes/_m/b.tsx': null })
  await expect
    .poll(() => requestError(server, url), { timeout: 10_000 })
    .toBeUndefined()
})
