import type { RouteKind, Scenario } from '../../src/protocol.ts'

const plain = (kind: string): RouteKind => ({ kind, groupings: [], chunks: 0 })

export const scenario: Scenario = {
  extra: true,
  name: 'layouts',
  description:
    'Staying guarded layouts with route data readers, navigation and head tags',
  cpu: 4,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': plain('index'),
    '/prime': plain('prime'),
    '/repo': plain('layout'),
    '/repo/issues': plain('layout'),
    '/repo/issues/': plain('list'),
    '/repo/issues/$id': plain('detail'),
  },
  steps: [
    {
      name: 'list',
      kind: 'list',
      click: 'list',
      expect: 'list',
      firstVisit: true,
    },
    {
      name: 'detail',
      kind: 'detail',
      click: 'detail',
      expect: 'detail',
      firstVisit: true,
    },
  ],
  plugin: { autoCodeSplitting: false },
}
