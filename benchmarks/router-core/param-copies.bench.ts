import { expect } from 'vitest'
import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import { coreBench } from './bench'
import {
  consumeBenchValue,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'

const root = new BaseRootRoute({})
const item = new BaseRoute({
  getParentRoute: () => root,
  path: '/shops/$shop/posts/$post',
  params: { parse: (params) => params },
})
const router = createCoreBenchRouter({
  routeTree: root.addChildren([item]),
  history: createBenchHistory('/shops/a/posts/42'),
})
router.history.destroy()

const paths = Array.from({ length: 64 }, (_, i) => `/shops/acme/posts/${i}`)
for (const [i, path] of paths.entries()) {
  const [, params, route] = router.getMatchedRoutes(path)
  expect(route).toBe(item)
  expect(params.post).toBe(String(i))
  expect(Object.getPrototypeOf(params)).toBeNull()
  params.post = 'mutated'
  expect(router.getMatchedRoutes(path)[1].post).toBe(String(i))
}

coreBench('getMatchedRoutes: warm public copies (64 paths)', () => {
  let count = 0
  for (const path of paths) {
    count += router.getMatchedRoutes(path)[1].post!.length
  }
  consumeBenchValue(count)
})
