import type { RouteKind, Scenario, Step } from '../../src/protocol.ts'

const split: RouteKind = {
  kind: 'split',
  groupings: [['loader', 'component']],
  chunks: 1,
}
const routes: Record<string, RouteKind> = {
  '/': { kind: 'index', groupings: [], chunks: 0 },
  '/prime': { kind: 'prime', groupings: [], chunks: 0 },
  '/a': { ...split, kind: 'none' },
  '/b': split,
  '/c': split,
  '/d': split,
}

function step(id: string, mode: NonNullable<Step['splitPreload']>): Step {
  return {
    name:
      mode === 'disabled'
        ? 'none'
        : mode === 'idle-hover-fast'
          ? `${mode} (synthetic 40 ms)`
          : mode,
    kind: routes[`/${id}`]!.kind,
    click: `to-${id}`,
    expect: id,
    firstVisit: true,
    hoverMs: mode === 'idle-hover-fast' ? 0 : 240,
    splitPreload: mode,
  }
}

export const scenario: Scenario = {
  extra: true,
  name: 'preload-triggers',
  description:
    'Split loader + component: disabled, intent, idle code + hover data, and an in-flight click',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: true,
  routes,
  steps: [
    step('a', 'disabled'),
    step('b', 'intent'),
    step('c', 'idle-hover'),
    step('d', 'idle-hover-fast'),
  ],
  plugin: {
    autoCodeSplitting: true,
    codeSplittingOptions: {
      defaultBehavior: [],
      splitBehavior: ({ routeId }: { routeId: string }) =>
        routes[routeId]?.groupings,
    },
  },
}
