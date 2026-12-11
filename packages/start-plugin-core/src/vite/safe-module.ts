import path from 'node:path'

export type SafeModuleEnvironment = {
  addSafeModule?: (id: string) => void
}

function normalizeSafeModuleId(id: string): string {
  const queryIndex = id.indexOf('?')
  if (queryIndex === -1) {
    return path.posix.normalize(id.replace(/\\/g, '/'))
  }

  const filePath = path.posix.normalize(
    id.slice(0, queryIndex).replace(/\\/g, '/'),
  )
  return `${filePath}${id.slice(queryIndex)}`
}

/**
 * Registers a resolved module ID as safe for Vite 8.4+'s allow-list mode
 * (`server.fs.strict: 'extended'` with `server.fs.allow: []`).
 * No-ops on Vite versions that do not expose `environment.addSafeModule`.
 */
export function addSafeModule(
  environment: object | undefined,
  id: string | null | undefined,
): void {
  if (!id || id.startsWith('\0') || !environment) {
    return
  }

  const safeEnvironment = environment as SafeModuleEnvironment
  if (typeof safeEnvironment.addSafeModule === 'function') {
    safeEnvironment.addSafeModule(normalizeSafeModuleId(id))
  }
}
