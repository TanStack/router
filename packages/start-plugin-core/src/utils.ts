import path from 'node:path'

const isWindows: boolean =
  typeof process !== 'undefined' && process.platform === 'win32'
const windowsSlashRE = /\\/g

/**
 * Read `build.rolldownOptions` from a build config. Vite 8 still accepts
 * `build.rollupOptions` as a deprecated alias, and a user config can reach a
 * plugin before Vite maps it.
 */
export function getBundlerOptions(build: any): any {
  return build?.rolldownOptions ?? build?.rollupOptions
}

export function resolveViteId(id: string) {
  return `\0${id}`
}

export function createIdFilter(ids: Array<string>): RegExp {
  return new RegExp(`^(?:${ids.map(escapeRegExp).join('|')})$`)
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function createLogger(prefix: string) {
  const label = `[${prefix}]`
  return {
    log: (...args: any) => console.log(label, ...args),
    debug: (...args: any) => console.debug(label, ...args),
    info: (...args: any) => console.info(label, ...args),
    warn: (...args: any) => console.warn(label, ...args),
    error: (...args: any) => console.error(label, ...args),
  }
}

function slash(path: string): string {
  return path.replace(windowsSlashRE, '/')
}

export function normalizePath(id: string): string {
  return path.posix.normalize(isWindows ? slash(id) : id)
}

/**
 * When a document is the shell of SPA mode: always in dev, and in a build when
 * the prerenderer asks for it. The built server can run in another runtime, such
 * as workerd, that does not have the environment variables of the build.
 */
export function getShellEnv(spaEnabled: boolean | undefined, isDev: boolean) {
  return !spaEnabled ? 'false' : isDev ? 'true' : 'request'
}
