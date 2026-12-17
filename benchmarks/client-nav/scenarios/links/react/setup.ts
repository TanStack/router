import { createScenarioSetup } from '../../harness'
import { linkAppPath, verifyVariant } from '../../linkBenchmark'
import { assertLinks, scenarioSteps, stepDefs } from '../shared'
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
    assertAfterStep: (index, container) => {
      assertLinks(index, container, active)
      if (
        container.querySelector(
          'a[data-status="active"]:not([aria-current="page"])',
        )
      ) {
        throw new Error(`Missing current-page marker at step ${index}`)
      }
      if (index === 0) {
        check?.(container)
      }
      const href = stepDefs[index]!.activeHrefPart
      if (href) {
        const id = href.slice('/items/'.length)
        const label = container.querySelector(`[data-testid="go-item-${id}"]`)
          ?.parentElement?.lastElementChild
        if (
          label?.textContent !== `Item ${id} ${active ? 'on' : 'off'}` ||
          label.getAttribute('href') !== href
        ) {
          throw new Error(`Unexpected item label or href at step ${index}`)
        }
      }
    },
  })
}
