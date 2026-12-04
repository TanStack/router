import { ASSET_QUERY_RE, identify } from '@tanstack/router-utils/compiler'
import { isCSSRequest } from 'vite'
import { SCRIPT_ID_RE } from '../compiler/scope'
import { scriptTransform } from './script-transform'
import type { Environment, Plugin } from 'vite'
import type { ViteCompilerState } from './compiler-state'
import type { TransformHandler } from './script-transform'

/** Ids the late import-protection pass never compiles (a file's bytes, or served by the pre plugin). */
const LATE_PASS_EXCLUDE: Array<RegExp> = [SCRIPT_ID_RE, /^\0/, ASSET_QUERY_RE]

/** A JSON module (Vite's JSON plugin's ids). */
const JSON_RE = /\.json(?:$|\?)/

/**
 * The JavaScript Vite writes of a file's bytes: a stylesheet, JSON, an asset
 * type, the app's `assetsInclude` too.
 */
function isBytesModule(environment: Environment, id: string): boolean {
  return (
    isCSSRequest(id) ||
    JSON_RE.test(id) ||
    environment.config.assetsInclude(identify(id).path)
  )
}

/** Whether the late pass of a compiler environment takes the module `id`. */
export function latePassTakes(environment: Environment, id: string): boolean {
  return (
    !LATE_PASS_EXCLUDE.some((re) => re.test(id)) &&
    !isBytesModule(environment, id)
  )
}

/**
 * The late pass: modules whose id is not
 * JS/TS but whose code reaches us as JS through other plugins (`.mdx`, a
 * compiled `.vue` module, custom types) are judged with the `import-edges`
 * planner, and compiled by start-env in place
 * (`StartEnvConfig.late`), after the framework plugins (`post`), their
 * positions mapped through the combined source map.
 */
export function latePassPlugin(state: ViteCompilerState): Plugin {
  // (one handler per environment)
  const handlers = new Map<string, TransformHandler | null>()
  const handlerOf = (name: string) => {
    let handler = handlers.get(name)
    if (handler === undefined) {
      const env = state.envOf(name)
      handler = env ? scriptTransform(state, env, 'late') : null
      handlers.set(name, handler)
    }
    return handler
  }
  return {
    name: 'tanstack-start:compiler-late',
    enforce: 'post',
    applyToEnvironment(e) {
      return state.envNames.has(e.name)
    },
    transform: {
      // (whatever its text: a module whose last import an edit removed
      // compiles again, and its records go)
      filter: { id: { exclude: LATE_PASS_EXCLUDE } },
      handler(code, id, options) {
        if (isBytesModule(this.environment, id)) {
          return null
        }
        const handler = handlerOf(this.environment.name)
        return handler ? handler.call(this, code, id, options) : null
      },
    },
  }
}
