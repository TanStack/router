import type { RouteKind, Scenario, Step } from '../../src/protocol.ts'

// One step per router mechanism, each compared with the plain `none` route in
// the within-build table. The 50 ms `/guard` layout reproduces chunk and
// loader requests waiting for an async beforeLoad.
const deep = '/d/e/f/g/h/i'
const plain = (kind: string): RouteKind => ({ kind, groupings: [], chunks: 0 })
const routes: Record<string, RouteKind> = {
  '/': plain('index'),
  '/prime': plain('prime'),
  '/n': plain('none'),
  '/al': plain('async-loader'),
  '/bl': plain('before-load'),
  '/abl': plain('async-before-load'),
  '/hd': plain('head'),
  '/q': plain('search'),
  '/d': plain('layout'),
  '/d/e': plain('layout'),
  '/d/e/f': plain('layout'),
  '/d/e/f/g': plain('layout'),
  '/d/e/f/g/h': plain('layout'),
  [deep]: plain('layout'),
  [`${deep}/a`]: plain('deep'),
  [`${deep}/b`]: plain('deep'),
  '/guard': plain('layout'),
  '/guard/a': { kind: 'guarded', groupings: [['component']], chunks: 1 },
  '/guard/b': { kind: 'guarded', groupings: [['component']], chunks: 1 },
  '/guard/l': { kind: 'guarded-loader', groupings: [['loader']], chunks: 1 },
  '/u': { kind: 'component', groupings: [['component']], chunks: 1 },
}

const step = (
  name: string,
  kind: string,
  click: string,
  expect: string,
  firstVisit = true,
): Step => ({ name, kind, click, expect, firstVisit })

const steps: Array<Step> = [
  step('none', 'none', 'to-n', 'n'),
  step('async loader', 'async-loader', 'to-al', 'al'),
  step('beforeLoad', 'before-load', 'to-bl', 'bl'),
  step('async beforeLoad', 'async-before-load', 'to-abl', 'abl'),
  step('head', 'head', 'to-hd', 'hd'),
  step('search enter', 'search', 'to-q-1', 'q'),
  step('search change', 'search', 'to-q-2', 'q', false),
  step('deep enter', 'deep', 'to-da', 'da'),
  step('deep sibling', 'deep', 'to-db', 'db'),
  step('guarded split a', 'guarded', 'to-ga', 'ga'),
  step('guarded split b', 'guarded', 'to-gb', 'gb'),
  step('guarded split loader', 'guarded-loader', 'to-gl', 'gl'),
  step('unguarded split', 'component', 'to-u', 'u'),
]

export const scenario: Scenario = {
  extra: true,
  name: 'probe',
  description:
    'One route per mechanism: async loader, beforeLoad, head, search, deep nesting, 50 ms guard over split chunks',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: true,
  routes,
  steps,
  plugin: {
    autoCodeSplitting: true,
    codeSplittingOptions: {
      defaultBehavior: [],
      splitBehavior: ({ routeId }: { routeId: string }) =>
        routes[routeId]?.groupings,
    },
  },
}
