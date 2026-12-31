import { expect, test } from 'vitest'
import { benchOptions, routeCount, treesPerIteration } from '../shared'
import type * as App from './src/main'

const appModulePath = './dist/app.js'
const { createRoutes } = (await import(
  /* @vite-ignore */ appModulePath
)) as typeof App

// Separate file, so its worker's JIT feedback never mixes with the mount loop.
test('client-mount-routes', async ({ bench }) => {
  let routeTree = createRoutes(routeCount)

  await bench('client-mount create routes (solid)', async () => {
    for (let i = 0; i < treesPerIteration; i++) {
      routeTree = createRoutes(routeCount)
    }
  }).run(benchOptions)

  expect(routeTree.children).toHaveLength(routeCount)
})

// A route can leave work for the first read of a hook. So this case also reads
// two hooks of every route, as if the app rendered all of them.
test('client-mount-route-hooks', async ({ bench }) => {
  let hooks: Array<Array<unknown>> = []

  await bench('client-mount create routes and read hooks (solid)', async () => {
    for (let i = 0; i < treesPerIteration; i++) {
      hooks = createRoutes(routeCount).children!.map((route) => [
        route.useParams,
        route.useLoaderData,
      ])
    }
  }).run(benchOptions)

  expect(hooks).toHaveLength(routeCount)
  expect(hooks.flat()).not.toContain(undefined)
})
