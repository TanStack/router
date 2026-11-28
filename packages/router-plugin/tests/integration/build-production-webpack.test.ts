/**
 * Production webpack client bundles carry nothing of the dev server's
 * additions (route HMR, React Refresh support).
 */
import { describe, test } from 'vitest'
import { frameworks } from '../build-harness'
import { expectProductionClientBundle } from '../production-bundle'

describe('webpack', () => {
  test.each(frameworks)(
    'a production %s client bundle has no dev-only code',
    async (framework) => {
      await expectProductionClientBundle('webpack', framework, true)
    },
  )

  // main read `mode` before webpack defaulted it to `production`.
  test('a production react client bundle of a configuration without mode has no dev-only code', async () => {
    await expectProductionClientBundle(
      'webpack',
      'react',
      true,
      undefined,
      true,
    )
  })
})
