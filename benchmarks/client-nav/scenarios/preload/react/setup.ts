import { setImmediate } from 'node:timers/promises'
import { createScenarioSetup } from '../../harness'
import { assertStepResult, scenarioSteps } from '../shared'
import type * as App from './src/main'

const appModulePath = './dist/app.js'
const { mountTestApp } = (await import(
  /* @vite-ignore */ appModulePath
)) as typeof App

export function setup() {
  return createScenarioSetup({
    frameworkLabel: 'React',
    mount: mountTestApp,
    steps: scenarioSteps,
    // Without a task boundary, React coalesces scheduler work across clicks.
    afterPreload: setImmediate,
    assertAfterStep: assertStepResult,
  })
}
