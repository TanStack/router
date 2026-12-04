import type { Scenario } from '../../src/protocol.ts'

// Search and hash changes that keep the route, on a route without a loader
// (`/v`) and on one whose loader depends on search param `a` but not `b`
// (`/s`). Each page keys its Marker to what it renders, so every change
// mounts a new one.
export const scenario: Scenario = {
  extra: true,
  name: 'search',
  description:
    'Search and hash changes: a route without a loader, and loaderDeps with a search param in and not in its deps',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: false,
  routes: {
    '/': { kind: 'index', groupings: [], chunks: 0 },
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/v': { kind: 'no-loader', groupings: [], chunks: 0 },
    '/s': { kind: 'loader-deps', groupings: [], chunks: 0 },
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
      name: 'enter (no loader)',
      kind: 'no-loader',
      click: 'to-v',
      expect: 'v',
      firstVisit: true,
    },
    {
      name: 'search (no loader)',
      kind: 'no-loader',
      click: 'to-v-search',
      expect: 'v',
      firstVisit: false,
    },
    {
      name: 'hash (no loader)',
      kind: 'no-loader',
      click: 'to-v-hash',
      expect: 'v',
      firstVisit: false,
    },
    {
      name: 'enter (loaderDeps)',
      kind: 'loader-deps',
      click: 'to-s',
      expect: 's',
      firstVisit: true,
    },
    {
      name: 'search in loaderDeps',
      kind: 'loader-deps',
      click: 'to-s-deps',
      expect: 's',
      firstVisit: false,
    },
    {
      name: 'search not in loaderDeps',
      kind: 'loader-deps',
      click: 'to-s-other',
      expect: 's',
      firstVisit: false,
    },
    {
      name: 'hash (loaderDeps)',
      kind: 'loader-deps',
      click: 'to-s-hash',
      expect: 's',
      firstVisit: false,
    },
  ],
  plugin: { autoCodeSplitting: false },
}
