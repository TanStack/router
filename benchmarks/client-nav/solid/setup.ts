import { createBaselineSetup } from '../baseline-setup.ts'
import type * as App from './app'

const appModulePath = './dist/app.js'
const { mountTestApp } = (await import(
  /* @vite-ignore */ appModulePath
)) as typeof App

export function setup() {
  return createBaselineSetup({
    frameworkLabel: 'Solid',
    mountTestApp,
  })
}
