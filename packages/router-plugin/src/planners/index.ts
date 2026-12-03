/**
 * The router planner (J2 route splitting, J3 route HMR) for hosts: the
 * standalone router hosts of this package and Start's hosts, which compose
 * it with the Start planners in one `compileModule` per module (one parse and
 * plan per module for both). A host passes the planner's configuration as
 * `perPlanner[ROUTER_PLANNER]` and a `routes` registry.
 */
export { routerPlanner } from './router'
export { ROUTE_COMPONENT_KEYS } from './hmr'
export { groupOptionsOf } from './decisions'
export {
  ROUTER_PLANNER,
  routerPlannerApplies,
  routerPlannerConfigDigest,
  routerPlannerConfigFrom,
} from './config'
export type { RouterPlannerConfig } from './config'
export { RouteRegistryView } from './registry'
export { DEPENDENCY_ID_RE } from './dependency-id'
