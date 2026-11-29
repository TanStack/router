/** Fixture-owned files, recorded before generation; generated support is free. */
import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import type { EnvironmentModuleGraph } from 'vite'

/** The native real path (Windows: no 8.3 short names), or the path as given if missing. */
function canonical(file: string) {
  const resolved = path.resolve(file)
  try {
    return realpathSync.native(resolved)
  } catch {
    return resolved
  }
}

const apps = new Map<
  string,
  { files: Record<string, string>; target: string }
>()

export function recordInputs(
  root: string,
  files: Record<string, string>,
  target?: string,
) {
  const absolute = canonical(root)
  const app = apps.get(absolute) ?? { files: {}, target: 'react' }
  const inputs = app.files
  for (const [file, source] of Object.entries(files)) {
    inputs[path.resolve(absolute, file)] = source
  }
  app.target = target ?? app.target
  apps.set(absolute, app)
}

export function inputsOf(file: string) {
  const canonicalFile = canonical(file)
  const entry = [...apps]
    .filter(([root]) => canonicalFile.startsWith(root + path.sep))
    .sort(([a], [b]) => b.length - a.length)[0]
  if (!entry) {
    throw new Error(`No fixture inputs recorded for ${file}`)
  }
  return {
    root: entry[0],
    target: entry[1].target,
    files: Object.fromEntries(
      Object.entries(entry[1].files).filter(([input]) => existsSync(input)),
    ),
  }
}

/** Invalidates the app's modules: the shared server watches no file. */
export function forgetApp(
  environment: { moduleGraph: EnvironmentModuleGraph },
  root: string,
) {
  const posix = (file: string) => file.replaceAll(path.sep, '/')
  const prefix = posix(root) + '/'
  for (const module of environment.moduleGraph.idToModuleMap.values()) {
    if (module.file && posix(module.file).startsWith(prefix)) {
      environment.moduleGraph.invalidateModule(module)
    }
  }
}
