/**
 * Production webpack client bundles without code splitting carry nothing of
 * the dev server's additions (route HMR, React Refresh support).
 */
import { describe, test } from 'vitest'
import { frameworks } from '../build-harness'
import { expectProductionClientBundle } from '../production-bundle'

describe('webpack', () => {
  // main added route HMR unless `NODE_ENV` was `production` at plugin creation.
  test.each(frameworks)(
    'a production %s client bundle without code splitting has no dev-only code',
    async (framework) => {
      await expectProductionClientBundle('webpack', framework, false)
    },
  )
})
