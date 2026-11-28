/**
 * Known bug (SPEC G15, J3.8): code injected for route HMR must not read a
 * binding of the user's route file. main: the injected React Refresh
 * bookkeeping constructs the user's imported `Map` class. It is built by the
 * first route module the page evaluates, so the route file is the root.
 */
import { expect, it } from 'vitest'
import { loadRoute } from './route-app'

const mapsLibrary = {
  'node_modules/maps/package.json': JSON.stringify({
    name: 'maps',
    type: 'module',
    exports: './index.js',
  }),
  // A map widget's class named Map, not a key-value store
  'node_modules/maps/index.js': `export class Map {
  constructor() { this.size = 0 }
  get(key) { return undefined }
}
`,
}

const route = `import { createRootRoute } from '@tanstack/react-router'
import { Map } from 'maps'
const cache = new Map()
export const Route = createRootRoute({
  loader: () => cache.size,
  component: () => <p>MARK_PAGE {String(Route.useLoaderData())}</p>,
})
`

it('a route file importing a binding named Map renders without route HMR', async () => {
  const app = await loadRoute(route, { files: mapsLibrary })
  expect(await app.run('return renderRoute()')).toContain('MARK_PAGE 0')
})

it('a route file importing a binding named Map renders with route HMR', async () => {
  const app = await loadRoute(route, { files: mapsLibrary, hmr: true })
  expect(await app.run('return renderRoute()')).toContain('MARK_PAGE 0')
})
