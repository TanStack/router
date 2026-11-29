// An Rsbuild build without RSC: the router planner splits the SSR build's route as the client's, and it renders.
import { expect, test } from 'vitest'
import { loadedModulesExpression } from '@tanstack/compiler-test-utils/importers'
import { buildStart } from '../../build-start'
import { routeFiles } from '../start-build-route-app'

test('the SSR build splits the route as the client build does, and renders it', async () => {
  const { client, ssr } = await buildStart({
    bundler: 'rsbuild',
    files: routeFiles,
    entry: 'src/entry.ts',
  })
  const script = `const loaded = () => [...${loadedModulesExpression}]
const atStart = loaded()
const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
await route.options.component.preload?.()
return {
  loader: atStart.includes('loader') ? 'eager' : 'lazy',
  component: atStart.includes('component') ? 'eager' : 'lazy',
  preloaded: loaded().includes('component'),
  page: await entry.renderPath(entry.getRouter().routeTree, '/'),
}`
  const expected = {
    loader: 'eager',
    component: 'lazy',
    preloaded: true,
    page: expect.stringContaining('MARK_COMPONENT'),
  }
  expect({
    client: (await client.run(script)).result,
    ssr: (await ssr.run(script)).result,
  }).toEqual({ client: expected, ssr: expected })
})
