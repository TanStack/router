/** Package layouts: hoisted (`npm`), pnpm's store, a linked workspace package, an npm alias. */
export type PackageLayout = 'npm' | 'pnpm' | 'workspace' | 'alias'

export type StartDeclaration =
  | 'peer'
  | 'optional-peer'
  | 'dependency'
  | 'optional-dependency'
  | 'start-server-core'
  | 'peer-meta-only'
  | 'none'

export function declarationFields(
  declaration: StartDeclaration,
  framework = 'react',
): Record<string, unknown> {
  const start = `@tanstack/${framework}-start`
  switch (declaration) {
    case 'peer':
      return { peerDependencies: { [start]: '*' } }
    case 'optional-peer':
      return {
        peerDependencies: { [start]: '*' },
        peerDependenciesMeta: { [start]: { optional: true } },
      }
    case 'dependency':
      return { dependencies: { [start]: '*' } }
    case 'optional-dependency':
      return { optionalDependencies: { [start]: '*' } }
    case 'start-server-core':
      return { dependencies: { '@tanstack/start-server-core': '*' } }
    case 'peer-meta-only':
      return { peerDependenciesMeta: { [start]: { optional: true } } }
    case 'none':
      return {}
  }
}

export interface TestPackage {
  name: string
  files: Record<string, string>
  declaration?: StartDeclaration
  manifest?: Record<string, unknown>
}

export interface InstalledPackage {
  files: Record<string, string>
  /** App symbolic links. */
  symlinks: Record<string, string>
  /** The app's `dependencies` entry for it. */
  dependency: Record<string, string>
  /** The specifier the app imports it by. */
  importAs: string
  /** Relative to the app root, as the bundler names its modules (a real path). */
  directory: string
}

/** `pkg` installed in the app in `layout`. */
export function installPackage(
  layout: PackageLayout,
  pkg: TestPackage,
): InstalledPackage {
  const key = layout === 'alias' ? `${pkg.name}-alias` : pkg.name
  const directory = {
    npm: `node_modules/${pkg.name}`,
    pnpm: `node_modules/.pnpm/${pkg.name.replace('/', '+')}@1.0.0/node_modules/${pkg.name}`,
    workspace: `packages/${pkg.name.replace('/', '-')}`,
    alias: `node_modules/${key}`,
  }[layout]
  const manifest = {
    name: pkg.name,
    version: '1.0.0',
    type: 'module',
    exports: { '.': './index.js', './*': './*' },
    ...declarationFields(pkg.declaration ?? 'none'),
    ...pkg.manifest,
  }
  const files: Record<string, string> = {
    [`${directory}/package.json`]: JSON.stringify(manifest, null, 2),
  }
  for (const [file, code] of Object.entries(pkg.files)) {
    files[`${directory}/${file}`] = code
  }
  return {
    files,
    symlinks:
      layout === 'pnpm' || layout === 'workspace'
        ? { [`node_modules/${pkg.name}`]: directory }
        : {},
    dependency: {
      [key]: layout === 'alias' ? `npm:${pkg.name}@1.0.0` : '1.0.0',
    },
    importAs: key,
    directory,
  }
}

export function appManifest(
  packages: ReadonlyArray<InstalledPackage>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: 'app',
    private: true,
    type: 'module',
    dependencies: Object.assign(
      { '@tanstack/react-start': '*' },
      ...packages.map((p) => p.dependency),
    ),
    ...extra,
  }
}
