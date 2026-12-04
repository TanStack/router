import type { Scenario } from '../../src/protocol.ts'

// A click while another navigation's 200 ms loader is pending. `interrupted`
// clicks the slow route, then `/c` right away; the timeline shows when the
// superseded loader was aborted and settled. `target` is the same route
// without an interruption.
export const scenario: Scenario = {
  extra: true,
  name: 'interrupt',
  description:
    'A navigation that interrupts another one whose 200 ms loader is still pending',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/slow': { kind: 'slow', groupings: [], chunks: 0 },
    '/b': { kind: 'target', groupings: [], chunks: 0 },
    '/c': { kind: 'target', groupings: [], chunks: 0 },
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
      name: 'slow',
      kind: 'slow',
      click: 'to-slow',
      expect: 'slow',
      firstVisit: true,
    },
    {
      name: 'target',
      kind: 'target',
      click: 'to-b',
      expect: 'b',
      firstVisit: true,
    },
    {
      name: 'interrupted',
      kind: 'target',
      click: 'to-c',
      expect: 'c',
      firstVisit: true,
      interrupts: 'to-slow',
    },
  ],
  plugin: { autoCodeSplitting: false },
}
