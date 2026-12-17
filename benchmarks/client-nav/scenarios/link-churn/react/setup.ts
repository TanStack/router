import { createScenarioSetup } from '../../harness'
import { linkAppPath, verifyVariant } from '../../linkBenchmark'
import { assertLinks, initialUrl, scenarioSteps } from '../shared'
import type { CheckIntent } from '../../linkBenchmark'
import type { LinkVariant } from '../../../react/linkVariants'
import type * as App from './src/main'

export async function setup(
  variant: LinkVariant = 'legacy',
  check?: CheckIntent,
) {
  const appModulePath = linkAppPath(variant)
  const { mountTestApp, selectLinks } = (await import(
    /* @vite-ignore */ appModulePath
  )) as typeof App
  const active = verifyVariant(variant, selectLinks(variant))
  return createScenarioSetup({
    frameworkLabel: 'React',
    mount: mountTestApp,
    steps: scenarioSteps,
    assertAfterStep(index, container) {
      assertLinks(index, container, active)
      if (index === 0) {
        check?.(container)
      }
    },
    initialUrl,
  })
}
