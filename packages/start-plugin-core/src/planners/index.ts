/**
 * The Start planners, and their arrays in the core's fixed order: a Start
 * env's `start-env` → `hydrate` → `router` → `import-edges`, the late pass's
 * `start-env` → `import-edges` (`startPlanners`). The session composes one
 * array per env.
 */
import { startEnvPlanner } from './start-env'
import type { Planner } from '@tanstack/router-utils/compiler'
import type { PackageClasses } from '../compiler/package-class'

export { START_ENV, startEnvPlanner } from './start-env'
export type { LateEscape, StartEnvConfig, VueHoist } from './start-env'
export { HYDRATE_PLANNER, createHydratePlanner } from './hydrate'
export type { HydratePlannerConfig } from './hydrate'
export { importEdgesPlanner } from './edges'
export type { ImportEdgesConfig, ImportRewrite } from './edges'

type StartPlannerSlots = {
  /** Whose modules' exports are followed (`PackageClasses.readsOnDemand`). */
  classes: Pick<PackageClasses, 'readsOnDemand'>
  /** The import-protection edge planner (J6). */
  importEdges: Planner | null
} & (
  | {
      late?: undefined
      /** The Hydrate planner (J5). */
      hydrate: Planner
      /** The router planner (J2/J3), when it runs in this env. */
      router: Planner | null
    }
  | {
      /** The late pass (`startEnvPlanner`): no derived module, no Hydrate or router planner. */
      late: true
    }
)

/** The planner array of one Start env, or of the late pass. */
export function startPlanners(slots: StartPlannerSlots): Array<Planner> {
  const planners: Array<Planner> = [
    startEnvPlanner({ classes: slots.classes, late: slots.late }),
  ]
  if (!slots.late) {
    planners.push(slots.hydrate)
    if (slots.router) {
      planners.push(slots.router)
    }
  }
  if (slots.importEdges) {
    planners.push(slots.importEdges)
  }
  return planners
}
