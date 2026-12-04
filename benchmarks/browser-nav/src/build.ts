import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { cacheDir, harnessRoot, repoRoot, sha256 } from './util.ts'
import type { Scenario } from './protocol.ts'
import type { Variant } from './variants.ts'

export interface AppBuild {
  dir: string
  jsBytes: number
  /** Hash of all emitted JavaScript; equal hashes mean an A/A comparison. */
  jsHash: string
}

const scenariosDir = path.join(harnessRoot, 'scenarios')

function realpath(file: string) {
  try {
    return fs.realpathSync(file)
  } catch {
    return file
  }
}

/** A bundled TanStack Router runtime module, from a checkout or a registry install. */
const ROUTER_MODULE =
  /[\\/](?:packages|@tanstack)[\\/](?:history|router-core|react-router)[\\/]/

/**
 * Every bundled router module must come from this variant's root, so a
 * resolution leak can never turn an A/B into an A/A.
 */
function checkProvenance(moduleIds: Array<string>, variant: Variant) {
  const sep = path.sep
  const routerRoots = [
    path.join(repoRoot, 'packages'),
    path.join(cacheDir, 'trees'),
    path.join(cacheDir, 'pins'),
  ].map((dir) => realpath(dir) + sep)
  const expected = realpath(path.join(variant.root, 'packages')) + sep
  let routerModules = 0
  for (const id of moduleIds) {
    if (id.startsWith('\0') || !path.isAbsolute(id)) {
      continue
    }
    const file = realpath(id.split('?')[0]!)
    if (file.startsWith(expected)) {
      routerModules++
    } else if (
      ROUTER_MODULE.test(file) ||
      routerRoots.some((root) => file.startsWith(root))
    ) {
      throw new Error(
        `${variant.label} (${variant.spec}) bundled ${file}, which is outside its router root ${expected}`,
      )
    }
  }
  if (!routerModules) {
    throw new Error(
      `${variant.label} (${variant.spec}) bundled no modules from ${expected}`,
    )
  }
}

/** Builds one scenario app against one variant's router packages. */
export async function buildApp(
  variant: Variant,
  scenario: Scenario,
  stagingRoot: string,
  options: { writeBackRouteTree?: boolean } = {},
): Promise<AppBuild> {
  const stage = path.join(stagingRoot, variant.id)
  for (const dir of [scenario.name, 'shared']) {
    fs.cpSync(path.join(scenariosDir, dir), path.join(stage, dir), {
      recursive: true,
      filter: (source) => path.basename(source) !== 'tsconfig.json',
    })
  }
  // Transform options for the staged sources (the repo tsconfigs extend paths
  // that do not exist under the staging directory).
  fs.writeFileSync(
    path.join(stage, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        jsx: 'react-jsx',
        allowImportingTsExtensions: true,
        isolatedModules: true,
      },
    }),
  )
  for (const pkg of ['react-router', 'router-core', 'history']) {
    const link = path.join(stage, 'node_modules/@tanstack', pkg)
    fs.mkdirSync(path.dirname(link), { recursive: true })
    fs.rmSync(link, { force: true })
    fs.symlinkSync(path.join(variant.root, 'packages', pkg), link)
  }
  const root = path.join(stage, scenario.name)
  const outDir = path.join(stage, `${scenario.name}-dist`)
  const { tanstackRouter } = (await import(
    pathToFileURL(
      path.join(variant.root, 'packages/router-plugin/dist/esm/vite.js'),
    ).href
  )) as { tanstackRouter: (options: Record<string, unknown>) => any }

  const result = await build({
    root,
    configFile: false,
    logLevel: 'warn',
    mode: 'production',
    plugins: [
      tanstackRouter({
        target: 'react',
        routesDirectory: path.join(root, 'src/routes'),
        generatedRouteTree: path.join(root, 'src/routeTree.gen.ts'),
        ...scenario.plugin,
      }),
      react(),
    ],
    resolve: { dedupe: ['react', 'react-dom'] },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: true,
      reportCompressedSize: false,
    },
  })

  const moduleIds: Array<string> = []
  for (const output of Array.isArray(result) ? result : [result]) {
    for (const item of (output as { output: Array<any> }).output) {
      if (item.type === 'chunk') {
        moduleIds.push(...(item.moduleIds ?? Object.keys(item.modules)))
      }
    }
  }
  checkProvenance(moduleIds, variant)

  if (options.writeBackRouteTree) {
    fs.copyFileSync(
      path.join(root, 'src/routeTree.gen.ts'),
      path.join(scenariosDir, scenario.name, 'src/routeTree.gen.ts'),
    )
  }

  const jsFiles = fs
    .readdirSync(path.join(outDir, 'assets'))
    .filter((file) => file.endsWith('.js'))
    .sort()
  const contents = jsFiles.map((file) =>
    fs.readFileSync(path.join(outDir, 'assets', file)),
  )
  return {
    dir: outDir,
    jsBytes: contents.reduce((sum, data) => sum + data.length, 0),
    jsHash: sha256(Buffer.concat(contents)),
  }
}
