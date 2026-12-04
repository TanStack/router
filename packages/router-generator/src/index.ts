export {
  configError,
  configSchema,
  getConfig,
  resolveConfigPath,
  baseConfigSchema,
} from './config'
export type { Config, BaseConfig } from './config'

export { Generator, contentDigest } from './generator'
export { ownersLast } from './model/build'
export type { FileEventType, FileEvent, GeneratorEvent } from './generator'
export { logging } from './logger'
export type { Logger } from './logger'

export type { GeneratorPlugin } from './plugin/types'

export {
  capitalize,
  cleanPath,
  trimPathLeft,
  removeLeadingSlash,
  removeTrailingSlash,
  determineInitialRoutePath,
  replaceBackslash,
  routePathToVariable,
  removeUnderscores,
  resetRegex,
  multiSortBy,
  removeExt,
} from './utils'

export { routeCallOf } from './analyze/route-call'
export type {
  ForeignRoute,
  RouteCall,
  RouteConstructorName,
  RouteFileKind,
} from './analyze/route-call'

export { routeOptionPieces } from './types'
export type {
  RouteNode,
  ModelRoute,
  TreeModel,
  GetRouteNodesResult,
  GetRoutesByFileMapResult,
  GetRoutesByFileMapResultValue,
} from './types'

export {
  getRouteNodes as physicalGetRouteNodes,
  routesDirectoryMayList,
} from './filesystem/physical/getRouteNodes'
export { getRouteNodes as virtualGetRouteNodes } from './filesystem/virtual/getRouteNodes'

export { rootPathId } from './filesystem/physical/rootPathId'

export { createGeneratorSession } from './watch/session'
export type { GeneratorSession } from './watch/session'
