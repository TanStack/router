/**
 * The resolve hook an SSR entry registers to provide `cloudflare:workers` as
 * the worker runtime would (start-build-unresolvable-imports.test.ts).
 */
export const workerEnvModule = `export const env = { SECRET: 'MARK_ENV_SECRET' }`

export const workerResolveHook = `import { registerHooks } from 'node:module'
export const workerRequests = new Set()
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      workerRequests.add(specifier)
      return {
        url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(workerEnvModule)}),
        shortCircuit: true,
      }
    }
    return next(specifier, context)
  },
})`
