import { createScenarioSetup } from './scenarios/harness.ts'
import type { ScenarioSetupOptions, ScenarioStep } from './scenarios/harness.ts'

const lap: ReadonlyArray<{
  step: ScenarioStep
  pathname: string
  page?: number
}> = [
  { step: 'go-items-1', pathname: '/items/1' },
  {
    step: { type: 'click', testId: 'items-details', transient: true },
    pathname: '/items/1/details',
  },
  {
    step: {
      type: 'navigate',
      getOptions: () => ({
        to: '/items/$id/details',
        params: { id: 2 },
        replace: true,
      }),
    },
    pathname: '/items/2/details',
  },
  {
    step: { type: 'click', testId: 'items-parent', transient: true },
    pathname: '/items/2',
  },
  { step: 'go-search', pathname: '/search', page: 1 },
  {
    step: { type: 'click', testId: 'search-next-page', transient: true },
    pathname: '/search',
    page: 2,
  },
  {
    step: {
      type: 'navigate',
      getOptions: () => ({
        to: '/search',
        search: { page: 1, filter: 'all' },
        replace: true,
      }),
    },
    pathname: '/search',
    page: 1,
  },
  { step: 'go-ctx', pathname: '/ctx/1' },
  {
    step: {
      type: 'navigate',
      getOptions: () => ({
        to: '/ctx/$id',
        params: { id: 2 },
        replace: true,
      }),
    },
    pathname: '/ctx/2',
  },
  { step: 'go-items-2', pathname: '/items/2' },
]

export const ticksPerIteration = lap.length

export function createBaselineSetup(options: {
  frameworkLabel: string
  mountTestApp: ScenarioSetupOptions['mount']
}) {
  return createScenarioSetup({
    frameworkLabel: options.frameworkLabel,
    mount: options.mountTestApp,
    initialUrl: '/items/0',
    steps: lap.map(({ step }) => step),
    assertAfterStep(index, _, history) {
      const { pathname, page } = lap[index]!
      const location = history.location
      if (
        location.pathname !== pathname ||
        (page !== undefined &&
          new URLSearchParams(location.search).get('page') !== String(page))
      ) {
        throw new Error(
          `Unexpected location after baseline step ${index}: ${location.href}`,
        )
      }
    },
  })
}
