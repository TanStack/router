import { expect, test } from 'vitest'
import { Route } from '../src/embedded/root'
import { routeOptions } from './routeOptions'

test('a route module outside the routes directory keeps its server-only options in server code', () => {
  expect(Object.keys(routeOptions(Route)).sort()).toEqual([
    'component',
    'headers',
    'server',
    'ssr',
  ])
})
