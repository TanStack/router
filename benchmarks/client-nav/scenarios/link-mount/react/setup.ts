import { createScenarioSetup } from '../../harness'
import { checkIntent, linkAppPath, verifyVariant } from '../../linkBenchmark'
import { assertStepResult, createScenarioSteps, readyTestId } from '../shared'
import type { CheckIntent } from '../../linkBenchmark'
import type { LinkVariant } from '../../../react/linkVariants'
import type { LinkMountPreload } from '../shared'
import type * as App from './src/main'

export async function setup(
  preload: LinkMountPreload = 'default',
  variant: LinkVariant = preload === 'intent' ? 'legacy-intent' : 'legacy',
  check?: CheckIntent,
) {
  const appModulePath = linkAppPath(variant)
  const { mountIntentTestApp, mountTestApp, setLinksVisible, selectLinks } =
    (await import(/* @vite-ignore */ appModulePath)) as typeof App
  verifyVariant(variant, selectLinks(variant))
  if (preload === 'intent') {
    check = await checkIntent(variant)
  }
  return createScenarioSetup({
    frameworkLabel: 'React',
    mount: preload === 'intent' ? mountIntentTestApp : mountTestApp,
    steps: createScenarioSteps(setLinksVisible),
    assertAfterStep(index, container) {
      assertStepResult(index, container)
      if (index === 0) {
        check?.(container)
      }
    },
    readyTestId,
  })
}

export function setupFuture(variant: LinkVariant, check: CheckIntent) {
  return setup('default', variant, check)
}
