import { createScenarioSetup } from '../../harness'
import {
  createScenarioSteps,
  createStepAssertions,
  readyTestId,
} from '../shared'
import type * as App from './src/main'

const appModulePath = './dist/app.js'
const { mountTestApp, setDestinationRecorder, setLinkListState } =
  (await import(/* @vite-ignore */ appModulePath)) as typeof App

export function setup() {
  const assertions = createStepAssertions(setDestinationRecorder)
  const scenario = createScenarioSetup({
    frameworkLabel: 'Solid',
    mount: (container, history) => {
      assertions.attach()
      return mountTestApp(container, history)
    },
    steps: createScenarioSteps(setLinkListState),
    assertAfterStep: assertions.assertAfterStep,
    readyTestId,
  })
  return {
    ...scenario,
    async before() {
      try {
        await scenario.before()
      } finally {
        assertions.release()
      }
    },
  }
}
