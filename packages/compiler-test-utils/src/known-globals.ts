/**
 * Names code may read without declaring them: the environments' globals
 * (`globals` package), every one of the target included.
 */
import globals from 'globals'

/** Language globals `globals` 16.x does not list yet (`Temporal`). */
const languageNames = ['Temporal']

/** Globals a framework's own code defines for itself, which its runtime reads. */
const frameworkNames = [
  // Solid's hydration state (`generateHydrationScript()`)
  '_$HY',
  // Vue's feature flags, assigned to `globalThis` without a build plugin
  '__VUE_OPTIONS_API__',
  '__VUE_PROD_DEVTOOLS__',
  '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__',
]

/** Browser code's globals: no Node-only one (`process`, `Buffer`, `global`…), which would throw in a browser. */
export const clientGlobals: ReadonlySet<string> = new Set([
  ...Object.keys(globals.builtin),
  ...languageNames,
  ...Object.keys(globals.browser),
  ...frameworkNames,
])
