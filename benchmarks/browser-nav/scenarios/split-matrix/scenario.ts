import type { RouteKind, Scenario, Step } from '../../src/protocol.ts'

// One app whose routes cover every code-splitting kind. This table drives the
// router plugin's `splitBehavior`, the per-kind reports, and the fetch checks.
const routes: Record<string, RouteKind> = {
  '/': { kind: 'index', groupings: [], chunks: 0 },
  '/prime': { kind: 'prime', groupings: [], chunks: 0 },
  '/n': { kind: 'none', groupings: [], chunks: 0 },
  '/c': { kind: 'component', groupings: [['component']], chunks: 1 },
  '/l': { kind: 'loader', groupings: [['loader']], chunks: 1 },
  '/s/$id': {
    kind: 'separate',
    groupings: [['loader'], ['component']],
    chunks: 2,
  },
  '/t': { kind: 'together', groupings: [['loader', 'component']], chunks: 1 },
}

const steps: Array<Step> = [
  { name: 'none', kind: 'none', click: 'to-n', expect: 'n', firstVisit: true },
  {
    name: 'component',
    kind: 'component',
    click: 'to-c',
    expect: 'c',
    firstVisit: true,
  },
  {
    name: 'loader',
    kind: 'loader',
    click: 'to-l',
    expect: 'l',
    firstVisit: true,
  },
  {
    name: 'separate',
    kind: 'separate',
    click: 'to-s-1',
    expect: 's',
    firstVisit: true,
  },
  {
    name: 'separate (param)',
    kind: 'separate',
    click: 'to-s-2',
    expect: 's',
    firstVisit: false,
  },
  {
    name: 'together',
    kind: 'together',
    click: 'to-t',
    expect: 't',
    firstVisit: true,
  },
]

export const scenario: Scenario = {
  name: 'split-matrix',
  description:
    'Routes with every code-splitting kind (none, component, loader, separate, together); #9064 guard',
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
