import type { RouteKind, Scenario, Step } from '../../src/protocol.ts'

// Default caching (no gcTime override). Cold and cached laps are first
// visits with blocking loaders; warm laps are revisits that render cached data
// while the loader reloads in the background. Markers are keyed to the
// mounting click, so a render from cache is measured like any other.
const routes: Record<string, RouteKind> = {
  '/': { kind: 'index', groupings: [], chunks: 0 },
  '/prime': { kind: 'prime', groupings: [], chunks: 0 },
  '/n': { kind: 'none', groupings: [], chunks: 0 },
  '/f': { kind: 'fetch', groupings: [], chunks: 0 },
  '/fs': { kind: 'fetch-split', groupings: [['component']], chunks: 1 },
  '/blk': { kind: 'blocking', groupings: [], chunks: 0 },
}

const steps: Array<Step> = [
  { name: 'none', kind: 'none', click: 'to-n', expect: 'n', firstVisit: true },
  {
    name: 'fetch',
    kind: 'fetch',
    click: 'to-f',
    expect: 'f',
    firstVisit: true,
  },
  {
    name: 'fetch split',
    kind: 'fetch-split',
    click: 'to-fs',
    expect: 'fs',
    firstVisit: true,
  },
  {
    name: 'blocking',
    kind: 'blocking',
    click: 'to-blk',
    expect: 'blk',
    firstVisit: true,
  },
]

export const scenario: Scenario = {
  extra: true,
  name: 'swr',
  description:
    'Default caching: warm revisits render cached data, loaders (20 ms) reload in the background',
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
