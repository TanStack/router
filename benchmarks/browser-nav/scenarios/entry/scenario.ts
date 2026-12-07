import type { Scenario } from '../../src/protocol.ts'

// Ways into a navigation other than a Link: router.navigate() from a button,
// a redirect thrown in beforeLoad or in a loader, and a form submit. Each
// lands on its own route, identical to `/n`.
export const scenario: Scenario = {
  extra: true,
  name: 'entry',
  description:
    'Navigation entry points: router.navigate(), redirects from beforeLoad and loaders, form submit',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/t1': { kind: 'navigate', groupings: [], chunks: 0 },
    '/rb': { kind: 'redirect-before-load', groupings: [], chunks: 0 },
    '/t2': { kind: 'redirect-before-load', groupings: [], chunks: 0 },
    '/rl': { kind: 'redirect-loader', groupings: [], chunks: 0 },
    '/t3': { kind: 'redirect-loader', groupings: [], chunks: 0 },
    '/t4': { kind: 'form', groupings: [], chunks: 0 },
  },
  steps: [
    {
      name: 'link',
      kind: 'none',
      click: 'to-n',
      expect: 'n',
      firstVisit: true,
    },
    {
      name: 'router.navigate()',
      kind: 'navigate',
      click: 'navigate',
      expect: 't1',
      firstVisit: true,
    },
    {
      name: 'redirect in beforeLoad',
      kind: 'redirect-before-load',
      click: 'to-rb',
      expect: 't2',
      firstVisit: true,
    },
    {
      name: 'redirect in loader',
      kind: 'redirect-loader',
      click: 'to-rl',
      expect: 't3',
      firstVisit: true,
    },
    {
      name: 'form submit',
      kind: 'form',
      click: 'submit',
      expect: 't4',
      firstVisit: true,
    },
  ],
  plugin: { autoCodeSplitting: false },
}
