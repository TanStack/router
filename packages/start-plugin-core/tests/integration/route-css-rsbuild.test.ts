/**
 * The route CSS rows (`route-css-cases.ts`, SPEC J2.22) on Rsbuild's dev
 * server and in an Rsbuild production build.
 */
import { routeCssSuite } from './route-css-cases'

// On main a route's styles apply on every page (#4396).
const routeModuleCss = [
  'shows-component',
  'shows-error',
  'shows-not-found',
  'shows-pending',
  'shows-nothing',
]

routeCssSuite('rsbuild', {
  dev: routeModuleCss,
  build: routeModuleCss,
})
