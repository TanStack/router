/** The route CSS rows (SPEC J2.22) on Vite's dev server and in a Vite build. */
import { routeCssSuite } from './route-css-cases'

// On main a route's styles apply on every page (#4396).
const routeModuleCss = [
  'shows-component',
  'shows-error',
  'shows-not-found',
  'shows-pending',
  'shows-nothing',
]

routeCssSuite('vite', { dev: routeModuleCss, build: routeModuleCss })
