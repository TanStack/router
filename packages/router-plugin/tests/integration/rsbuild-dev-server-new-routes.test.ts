/**
 * Routes created while an Rsbuild dev server runs: a route file broken
 * or not handled yet is reported and added once fixed, and edits of created
 * and renamed routes, and of the root route, are hot updates.
 */
import { describeCreatedRoutes } from '../generator-dev-scenarios'

describeCreatedRoutes('rsbuild')
