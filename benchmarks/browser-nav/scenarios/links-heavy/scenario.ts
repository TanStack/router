import type { Scenario } from '../../src/protocol.ts'

// 500 always-mounted links whose active state flips on every navigation.
// Nothing is split, so there are no cold or cached laps.
export const scenario: Scenario = {
  name: 'links-heavy',
  description:
    '500 mounted <Link>s with active state, navigating between two list pages (render/commit cost)',
  cpu: 4,
  // At 4x, paint can flip by a whole frame near a vsync boundary; gate on commit.
  primary: ['commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/list-a': { kind: 'list', groupings: [], chunks: 0 },
    '/list-b': { kind: 'list', groupings: [], chunks: 0 },
  },
  steps: [
    {
      name: 'list a',
      kind: 'list',
      click: 'to-a',
      expect: 'a',
      firstVisit: true,
    },
    {
      name: 'list b',
      kind: 'list',
      click: 'to-b',
      expect: 'b',
      firstVisit: true,
    },
  ],
  plugin: { autoCodeSplitting: false },
}
