import path from 'node:path'
import { format } from 'node:util'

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

/**
 * The subset of Vite's `Logger` that `createLogger` forwards to. A bundler's
 * logger applies the user's log level, so passing one makes these logs follow it.
 */
export interface BaseLogger {
  info: (msg: string) => void
  warn: (msg: string) => void
  error: (msg: string) => void
}

export function createLogger(prefix: string, base?: BaseLogger) {
  const label = `[${prefix}]`
  if (base) {
    const line = (args: Array<any>) => `${label} ${format(...args)}`
    return {
      log: (...args: any) => base.info(line(args)),
      debug: (...args: any) => console.debug(label, ...args),
      info: (...args: any) => base.info(line(args)),
      warn: (...args: any) => base.warn(line(args)),
      error: (...args: any) => base.error(line(args)),
    }
  }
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
