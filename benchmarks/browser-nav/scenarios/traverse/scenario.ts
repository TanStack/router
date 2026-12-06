import type { Scenario } from '../../src/protocol.ts'

// Back and forward (history traversal) compared with Link pushes.
export const scenario: Scenario = {
  extra: true,
  name: 'traverse',
  description: 'History back/forward versus Link navigation',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/a': { kind: 'push', groupings: [], chunks: 0 },
  },
  steps: [
    {
      name: 'none',
      kind: 'none',
      click: 'to-n',
      expect: 'n',
      firstVisit: true,
    },
    {
      name: 'push',
      kind: 'push',
      click: 'to-a',
      expect: 'a',
      firstVisit: true,
    },
    {
      name: 'back',
      kind: 'push',
      click: 'back',
      expect: 'n',
      firstVisit: false,
    },
    {
      name: 'forward',
      kind: 'push',
      click: 'forward',
      expect: 'a',
      firstVisit: false,
    },
  ],
  plugin: { autoCodeSplitting: false },
}
