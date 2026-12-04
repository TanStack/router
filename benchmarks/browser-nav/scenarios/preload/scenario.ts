import type { RouteKind, Scenario, Step } from '../../src/protocol.ts'

// Five identical routes with a 100 ms loader, reached through Links with
// different preloading: none, intent with three hover dwells, and viewport
// (the Link on `/n`, preloaded while that page is shown). TanStack Router
// starts intent preloads after `defaultPreloadDelay` (50 ms) of hovering.
const fetchRoute: RouteKind = { kind: 'fetch', groupings: [], chunks: 0 }

const step = (
  name: string,
  click: string,
  expect: string,
  hoverMs?: number,
): Step => ({ name, kind: 'fetch', click, expect, firstVisit: true, hoverMs })

export const scenario: Scenario = {
  extra: true,
  name: 'preload',
  description:
    'Preloading a 100 ms loader: none, intent after 0/100/300 ms hover dwells, and viewport',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/a': fetchRoute,
    '/b': fetchRoute,
    '/c': fetchRoute,
    '/d': fetchRoute,
    '/e': fetchRoute,
  },
  steps: [
    {
      name: 'none',
      kind: 'none',
      click: 'to-n',
      expect: 'n',
      firstVisit: true,
    },
    step('viewport, 300 ms', 'to-e', 'e', 300),
    step('no preload, 300 ms hover', 'to-a', 'a', 300),
    step('intent, no dwell', 'to-b', 'b'),
    step('intent, 100 ms hover', 'to-c', 'c', 100),
    step('intent, 300 ms hover', 'to-d', 'd', 300),
  ],
  plugin: { autoCodeSplitting: false },
}
