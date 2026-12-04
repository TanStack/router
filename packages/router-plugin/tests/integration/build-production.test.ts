/**
 * Production client bundles carry nothing of the dev server's additions
 * (route HMR, React Refresh support): Vite, Rspack and Rsbuild (webpack:
 * build-production-webpack.test.ts).
 */
import { describe, test } from 'vitest'
import { frameworks } from '../build-harness'
import { expectProductionClientBundle, routeShapes } from '../production-bundle'

describe.each(['vite', 'rspack'] as const)('%s', (bundler) => {
  test.each(frameworks)(
    'a production %s client bundle has no dev-only code',
    async (framework) => {
      await expectProductionClientBundle(bundler, framework, true)
    },
  )

  // main read `mode` before Rspack defaulted it to `production`.
  if (bundler === 'rspack') {
    test('a production react client bundle of a configuration without mode has no dev-only code', async () => {
      await expectProductionClientBundle(
        bundler,
        'react',
        true,
        undefined,
        true,
      )
    })
  }

  // (routes whose route HMR compile differs, SPEC J3.7, G7)
  test.each(
    routeShapes.filter(({ name }) =>
      [
        'a route with lowercase components',
        'a root route',
        'a root route with context',
        'an explicitly undefined component',
      ].includes(name),
    ),
  )(
    'a production client bundle of $name has no dev-only code',
    async ({ route }) => {
      await expectProductionClientBundle(bundler, 'react', true, route)
    },
  )
})

test.each([true, false])(
  'a production react client bundle (autoCodeSplitting: %s) has no dev-only code (rsbuild)',
  async (autoCodeSplitting) => {
    await expectProductionClientBundle('rsbuild', 'react', autoCodeSplitting)
  },
)

// (the route HMR plugin runs in these builds too, SPEC G9, J2.4)
test.each(frameworks)(
  'a production %s client bundle without code splitting has no dev-only code (vite)',
  async (framework) => {
    await expectProductionClientBundle('vite', framework, false)
  },
)

// main added route HMR unless `NODE_ENV` was `production` at plugin creation.
describe('rspack', () => {
  test.each(frameworks)(
    'a production %s client bundle without code splitting has no dev-only code',
    async (framework) => {
      await expectProductionClientBundle('rspack', framework, false)
    },
  )
})
