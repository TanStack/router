/** Rsbuild dev, `behavior: 'error'`: a denied `?raw` asset of a `webpackContext` fails at the denied file, not as a loader crash. */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startRsbuildDevServer } from '../../rsbuild-dev-server'
import { app, byFileRule, webpackContext } from './asset-query-app'

test('rsbuild dev: a denied asset fails at the denied file', async () => {
  const server = await startRsbuildDevServer({
    compileTimeout: 60_000,
    importProtection: { behavior: 'error' },
    files: app(webpackContext('/secrets.*\\.ts$/'), byFileRule),
  })
  expect(server.errors.length).toBeGreaterThan(0)
  expect(server.errors.filter((e) => /Module build failed/.test(e))).toEqual([])
  expectDiagnostic(server.diagnostics, {
    severity: 'error',
    file: 'src/secrets.server.ts',
    root: server.root,
  })
})
