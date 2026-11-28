/**
 * A route file mounted at another path by the virtual route config (its id
 * changes, its text does not) is compiled again with what its new id decides
 * (SPEC J1.10, J2.13; `splitBehavior` reads the id), on each dev server.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectRouteIdChangeAfterWarmStart,
  expectRouteIdChangeRebuildsRoute,
} from '../generator-dev-scenarios'
import type { WebpackPluginInstance } from 'webpack'

test.each(['webpack', 'rsbuild', 'vite'] as const)(
  'a route id change rebuilds the route module (%s dev)',
  async (bundler) => {
    await expectRouteIdChangeRebuildsRoute(bundler)
  },
)

// (with hash snapshots webpack does not build a file written again unchanged)
test('a route id change rebuilds the route module written again unchanged (webpack dev, hash snapshots)', async () => {
  await expectRouteIdChangeRebuildsRoute('webpack', {
    rewritten: true,
    webpack: { snapshot: { module: { hash: true } } },
  })
})

// An app plugin's `buildModule` hook throws once, at the rebuild after the
// id change.
test('a failed rebuild of the route module fails one compilation, and the dev server goes on (webpack dev)', async () => {
  let builds = 0
  let failed = false
  const failsOnce: WebpackPluginInstance = {
    apply(compiler) {
      compiler.hooks.thisCompilation.tap('test-fails-once', (compilation) => {
        compilation.hooks.buildModule.tap('test-fails-once', (module) => {
          if (
            'resource' in module &&
            String(module.resource).endsWith('contact.tsx') &&
            builds++ === 1
          ) {
            failed = true
            throw new Error('the app plugin failed')
          }
        })
      })
    },
  }
  const app = await expectRouteIdChangeRebuildsRoute('webpack', {
    webpack: { plugins: [failsOnce] },
  })
  expect(failed).toBe(true)
  expectDiagnostic(app.diagnostics(), { severity: 'error' })
  const contact = await app.read('routes/contact.tsx')
  await app.edit({
    'routes/contact.tsx': contact.replace(
      'MARK_CONTACT',
      'MARK_CONTACT_EDITED',
    ),
  })
  await app.visit('/about', 'MARK_CONTACT_EDITED')
  expect(app.errors()).toEqual([])
})

// (a warm start restores the route module without compiling it)
test.each([
  { bundler: 'webpack', whileDown: false },
  { bundler: 'webpack', whileDown: true },
  { bundler: 'rsbuild', whileDown: false },
  { bundler: 'rsbuild', whileDown: true },
] as const)(
  'a route id change after a start from the persistent cache rebuilds the route module ($bundler dev, made while the server was down: $whileDown)',
  async ({ bundler, whileDown }) => {
    await expectRouteIdChangeAfterWarmStart(bundler, whileDown)
  },
)
