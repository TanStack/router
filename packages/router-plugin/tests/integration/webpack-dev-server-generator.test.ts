/**
 * The route generator on a running webpack dev server: route files created, renamed, moved and deleted keep their
 * `createFileRoute` path in line with their location, the live routes follow,
 * and each route's component loads on navigation.
 */
import { describeRouteFileUpkeep } from '../generator-dev-scenarios'

describeRouteFileUpkeep('webpack')
