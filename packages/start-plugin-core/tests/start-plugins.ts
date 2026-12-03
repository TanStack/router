/** Start's plugins as an app configures them, through the built package's `exports`; harness entries only where the app has none. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveModulePath } from 'exsolve'
import {
  workspacePackage,
  workspacePackageLinks,
} from '@tanstack/compiler-test-utils/workspace-packages'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { PluginOption } from 'vite'

export type StartFramework = 'react' | 'solid' | 'vue'

export type StartPluginOptions = Record<string, unknown>

export const startPackages: Record<StartFramework, string> = {
  react: '@tanstack/react-start',
  solid: '@tanstack/solid-start',
  vue: '@tanstack/vue-start',
}

type ViteFactory = (options?: StartPluginOptions) => Array<PluginOption>
type RsbuildFactory = (options?: StartPluginOptions) => RsbuildPlugin

/** The built module an app imports Start's plugin of `bundler` from (`@tanstack/<framework>-start/plugin/<bundler>`). */
export function startPluginFile(
  framework: StartFramework,
  bundler: 'vite' | 'rsbuild',
): string {
  const pkg = startPackages[framework]
  return resolveModulePath(`${pkg}/plugin/${bundler}`, {
    from: `${workspacePackage(pkg)}/`,
    conditions: ['import', 'node', 'default'],
  })
}

const factories = new Map<string, Promise<unknown>>()

function factory(
  framework: StartFramework,
  bundler: 'vite' | 'rsbuild',
): Promise<unknown> {
  const key = `${framework}/${bundler}`
  let loaded = factories.get(key)
  if (!loaded) {
    loaded = import(
      pathToFileURL(startPluginFile(framework, bundler)).href
    ).then((module: { tanstackStart: unknown }) => module.tanstackStart)
    factories.set(key, loaded)
  }
  return loaded
}

export function startPluginFactory(
  framework: StartFramework,
): Promise<ViteFactory> {
  return factory(framework, 'vite') as Promise<ViteFactory>
}

export function startRsbuildPluginFactory(
  framework: StartFramework,
): Promise<RsbuildFactory> {
  return factory(framework, 'rsbuild') as Promise<RsbuildFactory>
}

export interface HarnessEntries {
  client?: string
  server?: string
}

/** `start` with the harness's entries where neither `start` nor the app's `<srcDirectory>/client.*` / `server.*` give one. */
export function withHarnessEntries(
  root: string,
  start: StartPluginOptions,
  entries: HarnessEntries,
): StartPluginOptions {
  const srcDir = path.resolve(
    root,
    typeof start.srcDirectory === 'string' ? start.srcDirectory : 'src',
  )
  const own = existsSync(srcDir) ? readdirSync(srcDir) : []
  const options: StartPluginOptions = { ...start }
  for (const name of ['client', 'server'] as const) {
    const entry = entries[name]
    const configured = start[name] as { entry?: unknown } | undefined
    if (
      !entry ||
      configured?.entry !== undefined ||
      own.some((file) => new RegExp(`^${name}\\.[cm]?[jt]sx?$`).test(file))
    ) {
      continue
    }
    options[name] = {
      ...configured,
      entry: path.relative(srcDir, entry),
    }
  }
  return options
}

export async function startPlugins(
  framework: StartFramework,
  root: string,
  start: StartPluginOptions = {},
  entries: HarnessEntries = {},
): Promise<Array<PluginOption>> {
  const tanstackStart = await startPluginFactory(framework)
  return tanstackStart(withHarnessEntries(root, start, entries))
}

export async function startRsbuildPlugin(
  framework: StartFramework,
  root: string,
  start: StartPluginOptions = {},
  entries: HarnessEntries = {},
): Promise<RsbuildPlugin> {
  const tanstackStart = await startRsbuildPluginFactory(framework)
  return tanstackStart(withHarnessEntries(root, start, entries))
}

function exportedFile(root: string, subpath: string): string {
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as {
    exports: Record<string, string | { import?: unknown; default?: unknown }>
  }
  const entry = manifest.exports[subpath]!
  const target =
    typeof entry === 'string'
      ? entry
      : typeof entry.import === 'string'
        ? entry.import
        : ((entry.import as { default?: string } | undefined)?.default ??
          (entry.default as string))
  return path.join(root, target)
}

export function rscDependency(name: string): string {
  const rscPackage = workspacePackage('@tanstack/react-start-rsc')
  return path.dirname(
    createRequire(path.join(rscPackage, 'package.json')).resolve(
      `${name}/package.json`,
    ),
  )
}

export function rsbuildRscLinks(): Record<string, string> {
  return {
    ...workspacePackageLinks(['@tanstack/react-start-rsc']),
    'node_modules/react-server-dom-rspack': rscDependency(
      'react-server-dom-rspack',
    ),
  }
}

export async function rscPluginFactory(): Promise<() => PluginOption> {
  const { default: rsc } = (await import(
    pathToFileURL(exportedFile(rscDependency('@vitejs/plugin-rsc'), '.')).href
  )) as { default: () => PluginOption }
  return rsc
}
