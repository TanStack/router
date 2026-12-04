/**
 * The route asset rows (SPEC J2.22, J5.6, J5.7) in a Vite build, with and
 * without `"sideEffects": false`.
 */
import { routeAssetsSuite } from './route-assets-cases'

routeAssetsSuite('vite')
routeAssetsSuite('vite', { sideEffects: false })
routeAssetsSuite('vite', { app: 'lazy boundaries' })
