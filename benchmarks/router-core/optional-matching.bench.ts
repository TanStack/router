import { expect } from 'vitest'
import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import { coreBench } from './bench'
import {
  consumeBenchValue,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'

for (const [name, fallbacks, suffix] of [
  ['static winners', 0, ''],
  ['mixed winners', 4, ''],
  ['optional winners', 16, ''],
  ['tied static suffix', 16, '/end'],
] as const) {
  const root = new BaseRootRoute({})
  const catalog = new BaseRoute({
    getParentRoute: () => root,
    path: '/$store/catalog',
  })
  const featured = new BaseRoute({
    getParentRoute: () => catalog,
    path: 'featured/x0/x1/x2/x3',
  })
  // In the tie case only x-prefixed segments are optional: consuming "end"
  // would create a losing branch instead of measuring competitive alternatives.
  const optionals = Array.from(
    { length: 8 },
    (_, index) => `/${suffix ? 'x' : ''}{-$p${index}}`,
  ).join('')
  const category = new BaseRoute({
    getParentRoute: () => catalog,
    path: `$category${optionals}${suffix}`,
    params: { parse: (params) => params },
  })
  const history = createBenchHistory()
  const router = createCoreBenchRouter({
    routeTree: root.addChildren([catalog.addChildren([category, featured])]),
    history,
  })
  history.destroy()

  // Vary only the shared prefix. Each batch stays cold even on the second
  // lap: the 2,048 paths exceed twice the capacity of the match cache.
  const batches = Array.from({ length: 128 }, (_, batch) =>
    Array.from({ length: 16 }, (_, offset) => {
      const section = offset < fallbacks ? 'books' : 'featured'
      return `/${batch * 16 + offset}/catalog/${section}/x0/x1/x2/x3${suffix}`
    }),
  )
  for (const [index, path] of batches[0]!.entries()) {
    const [, params, winner] = router.getMatchedRoutes(path)
    expect(winner).toBe(index < fallbacks ? category : featured)
    expect(params.category).toBe(index < fallbacks ? 'books' : undefined)
  }
  for (let i = 0; i < 1024; i++) {
    router.getMatchedRoutes(`/prefill-${i}`)
  }

  let cursor = 0
  const label = `getMatchedRoutes: cold optional competition, ${name} (16 paths)`
  coreBench(label, () => {
    const paths = batches[cursor]!
    cursor = (cursor + 1) % batches.length
    let count = 0
    for (const path of paths) {
      count += router.getMatchedRoutes(path)[0].length
    }
    consumeBenchValue(count)
  })
}
