/** Route generator bugs main had (oracle/KNOWN-BUGS.md): the correct behaviour. */
import path from 'node:path'
import { parseSync } from 'vite'
import { describe, expect } from 'vitest'
import { generate, read, rootRoute } from './app'
import { routeIdOf } from './route-id'
import { test } from './test'
import type { Fixtures } from './test'

/** Generates and loads an app whose `routes/moved.tsx` holds `source`; returns that file as written. */
async function generateMovedRoute(
  createApp: Fixtures['createApp'],
  routesOf: Fixtures['routesOf'],
  source: string,
  otherFiles: Record<string, string> = {},
) {
  const root = await createApp({
    'routes/__root.tsx': rootRoute(),
    'routes/moved.tsx': source,
    ...otherFiles,
  })
  const { generatedRouteTree } = await generate(root, {
    routesDirectory: path.join(root, 'routes'),
    generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
  })
  await routesOf(generatedRouteTree)
  return read(root, 'routes/moved.tsx')
}

describe('route constructor imports', () => {
  // On main, the constructor is recognized by its callee name, not its import.
  test('a moved route with an aliased import of the constructor gets the id of its new path', async ({
    createApp,
    routesOf,
  }) => {
    const written = await generateMovedRoute(
      createApp,
      routesOf,
      `import { createFileRoute as route } from '@tanstack/react-router'
export const Route = route('/old')({})`,
    )
    expect(await routeIdOf(written)).toBe('/moved')
  })

  // On main, the generator adds a second `createFileRoute` import.
  test('a moved route importing createFileRoute from a module of the app stays a valid module', async ({
    createApp,
    routesOf,
  }) => {
    const written = await generateMovedRoute(
      createApp,
      routesOf,
      `import { createFileRoute } from '../lib/router'
export const Route = createFileRoute('/old')({})`,
      {
        'lib/router.ts': `export { createFileRoute } from '@tanstack/react-router'`,
      },
    )
    const { errors } = parseSync('route.tsx', written, {
      sourceType: 'module',
      showSemanticErrors: true,
    })
    expect(errors.map((error) => error.message)).toEqual([])
  })
})
