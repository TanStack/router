import type { ViteRscForwardSsrResolverStrategy } from './types'

/**
 * Generates the SSR environment's resolver, which forwards lookups to the RSC
 * environment. `loadModule` is built into an `import()`, so production builds
 * keep the loaded entry. Development must load it on every call for HMR.
 */
export function generateViteRscForwarder(
  strategy: ViteRscForwardSsrResolverStrategy,
  opts: { memoizeModules: boolean },
): string {
  const loadEntry = `await import.meta.viteRsc.loadModule(${JSON.stringify(strategy.sourceEnvironmentName)}, ${JSON.stringify(strategy.sourceEntry)})`
  const lookup = `[${JSON.stringify(strategy.exportName)}](id, access)`

  if (!opts.memoizeModules) {
    return `export async function getServerFnById(id, access) {
  const entry = ${loadEntry}
  return entry${lookup}
}`
  }

  return `let entry
export function getServerFnById(id, access) {
  return entry ? entry${lookup} : loadServerFn(id, access)
}
async function loadServerFn(id, access) {
  entry = ${loadEntry}
  return entry${lookup}
}`
}
