import { expect } from 'vitest'
import { createRouteResolver } from '@tanstack/router-core'
import { coreBench } from './bench'
import { consumeBenchValue, createMixedRouteTree } from './helpers'

const warm = createRouteResolver({ routeTree: createMixedRouteTree() })
const cold = createRouteResolver({ routeTree: createMixedRouteTree() })
const batches = Array.from({ length: 32 }, (_, batch) =>
  Array.from({ length: 64 }, (_, index) => {
    const id = batch * 64 + index
    return `/orgs/acme-${id}/items-${(id % 25) * 4 + 1}/item-${id}`
  }),
)
const paths = batches[0]!
for (const [index, path] of paths.entries()) {
  expect(warm(path)?.fullPath).toBe(
    `/orgs/$orgId/items-${(index % 25) * 4 + 1}/$itemId`,
  )
}
expect(cold(paths[0]!)).toHaveProperty(
  'fullPath',
  '/orgs/$orgId/items-1/$itemId',
)
for (let i = 0; i < 1024; i++) {
  cold(`/prefill-${i}`)
}

let cursor = 0
coreBench('createRouteResolver: warm nested params (64 paths)', () => {
  let length = 0
  for (const path of paths) {
    length += warm(path)!.fullPath.length
  }
  consumeBenchValue(length)
})

coreBench('createRouteResolver: cold nested params (64 paths)', () => {
  const batch = batches[cursor]!
  cursor = (cursor + 1) % batches.length
  let length = 0
  for (const path of batch) {
    length += cold(path)!.fullPath.length
  }
  consumeBenchValue(length)
})
