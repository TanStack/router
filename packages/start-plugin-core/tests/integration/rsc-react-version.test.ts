// An RSC build checks the app's React, as its bundler resolves it (aliases
// included), before it compiles: React 18 fails saying RSC needs React 19 (the
// packages' peer ranges admit React 18 without RSC), React's experimental
// channel (major 0) builds, and an app where react does not resolve is told so.
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveModulePath } from 'exsolve'
import react from '@vitejs/plugin-react'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { expect, onTestFinished, test } from 'vitest'
import { rejection } from '../importProtection/start-apps'
import { buildStart } from '../build-start'
import { startBundlers } from '../build-harness'
import { documentRootFile } from '../request-probe'
import {
  rsbuildRscLinks,
  rscDependency,
  rscPluginFactory,
  startPluginFile,
} from '../start-plugins'
import { rsbuildEntries } from './route-css-cases'

test.for(startBundlers)(
  '%s build with RSC on and React 18: fails naming the React version',
  async (bundler) => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'node_modules/react/package.json': JSON.stringify({
            name: 'react',
            version: '18.3.1',
          }),
          'src/entry.ts': `export {}\n`,
        },
        entry: 'src/entry.ts',
        start: { rsc: { enabled: true } } as never,
      }),
    )
    expect(String(error)).toContain(
      'React Server Components (`rsc.enabled`) need React 19 or later, and this app has react@18.3.1',
    )
  },
)

// Run apart: this process's NODE_PATH (pnpm's bin shims) reaches the store's react
const configuredWithoutReact = {
  vite: `const { build } = await import(VITE)
await build({ configFile: false, logLevel: 'silent', plugins: [tanstackStart({ rsc: { enabled: true } })] })`,
  rsbuild: `const { createRsbuild } = await import(RSBUILD)
const rsbuild = await createRsbuild({ cwd: process.cwd(), rsbuildConfig: { plugins: [tanstackStart({ rsc: { enabled: true } })] } })
await rsbuild.build()`,
}

test.for(startBundlers)(
  '%s build with RSC on and no react installed: fails saying react does not resolve',
  async (bundler) => {
    // An app directory without a node_modules above it
    const root = mkdtempSync(path.join(realpathSync(os.tmpdir()), 'no-react-'))
    onTestFinished(() => rmSync(root, { recursive: true, force: true }))
    // (an app's router and routes: the check runs before the app compiles)
    mkdirSync(path.join(root, 'src/routes'), { recursive: true })
    writeFileSync(
      path.join(root, 'src/router.ts'),
      'export const getRouter = () => undefined\n',
    )
    writeFileSync(path.join(root, 'src/routes/__root.tsx'), documentRootFile)
    const url = (file: string) => JSON.stringify(pathToFileURL(file).href)
    const { stdout } = await runNodeProgram(
      `const { tanstackStart } = await import(${url(startPluginFile('react', bundler))})
const VITE = ${url(resolveModulePath('vite', { from: import.meta.url }))}
const RSBUILD = ${url(resolveModulePath('@rsbuild/core', { from: import.meta.url }))}
try {
  ${configuredWithoutReact[bundler]}
  process.stdout.write('built')
} catch (error) {
  process.stdout.write(String(error?.message ?? error))
}`,
      { cwd: root, env: { ...process.env, NODE_PATH: undefined } },
    )
    // (Vite's build error holds it)
    expect(stdout).toContain(
      `[tanstack-start] React Server Components (\`rsc.enabled\`) need React 19 or later, and react does not resolve from ${root}. Install react and react-dom 19, or turn RSC off.`,
    )
  },
)

test('rsbuild build with RSC on and React from the experimental channel (version 0.0.0-experimental-…): serves its page', async () => {
  // The workspace's React, versioned as an experimental build
  const react = rscDependency('react')
  const manifest = JSON.parse(
    readFileSync(path.join(react, 'package.json'), 'utf8'),
  ) as Record<string, unknown>
  const built = await buildStart({
    bundler: 'rsbuild',
    files: {
      ...rsbuildEntries,
      'node_modules/react/package.json': JSON.stringify({
        ...manifest,
        version: '0.0.0-experimental-1a2b3c4d-20261201',
      }),
      'src/routes/__root.tsx': documentRootFile,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>MARK_PAGE</main>
}
`,
    },
    symlinks: {
      ...rsbuildRscLinks(),
      ...Object.fromEntries(
        readdirSync(react)
          .filter((name) => name !== 'package.json')
          .map((name) => [
            `node_modules/react/${name}`,
            path.join(react, name),
          ]),
      ),
    },
    start: { rsc: { enabled: true } } as never,
  })
  const { url } = await built.preview()
  const response = await fetch(url)
  expect(response.status).toBe(200)
  expect(await response.text()).toContain('<main>MARK_PAGE</main>')
})

const react18 = {
  'node_modules/react/package.json': JSON.stringify({
    name: 'react',
    version: '18.3.1',
  }),
}

/** A react package of `version`: the workspace's React (`dir`), its manifest saying `version`. */
function reactPackageAt(dir: string, version: string) {
  const react = rscDependency('react')
  const manifest = JSON.parse(
    readFileSync(path.join(react, 'package.json'), 'utf8'),
  ) as Record<string, unknown>
  return {
    files: {
      [`${dir}/package.json`]: JSON.stringify({ ...manifest, version }),
    },
    symlinks: Object.fromEntries(
      readdirSync(react)
        .filter((name) => name !== 'package.json')
        .map((name) => [`${dir}/${name}`, path.join(react, name)]),
    ),
  }
}

/**
 * A Vite RSC build's options, as an app's `vite.config.ts` has them
 * (`@vitejs/plugin-rsc`, `@vitejs/plugin-react`), with `react` aliased to the
 * app's `node_modules/react-aliased` (by its path) when `alias` is set.
 */
async function viteRscApp(alias: boolean) {
  const rsc = await rscPluginFactory()
  return {
    symlinks: {
      ...workspacePackageLinks(['@tanstack/react-start-rsc']),
      'node_modules/@vitejs/plugin-rsc': rscDependency('@vitejs/plugin-rsc'),
    },
    viteConfig: {
      plugins: [
        rsc(),
        react(),
        alias && {
          name: 'test:react-alias',
          config: (config: { root?: string }) => ({
            resolve: {
              alias: {
                react: path.join(
                  config.root ?? process.cwd(),
                  'node_modules/react-aliased',
                ),
              },
            },
          }),
        },
      ],
    },
  }
}

async function viteRscBuild(
  files: Record<string, string>,
  symlinks: Record<string, string>,
  alias: boolean,
) {
  const app = await viteRscApp(alias)
  return buildStart({
    bundler: 'vite',
    files: {
      ...rsbuildEntries,
      'src/routes/__root.tsx': documentRootFile,
      ...files,
    },
    symlinks: { ...app.symlinks, ...symlinks },
    viteConfig: app.viteConfig as never,
    start: { rsc: { enabled: true } } as never,
  })
}

/**
 * 'built' once the build finished (the harness's dangling-name check of the
 * production client reads plugin-rsc's `__vite_rsc_require__`, a name of its
 * runtime: a finished build); its error otherwise.
 */
function builtPastTheCheck(build: Promise<unknown>): Promise<string> {
  return build.then(
    () => 'built',
    (error: unknown) =>
      error instanceof Error && error.name === 'DanglingNameError'
        ? 'built'
        : String(error),
  )
}

// The Rsbuild check resolves react with Node, not Rspack (KNOWN-BUGS)
test('vite build with RSC on, React 18 at the root and an alias to React 19: builds', async () => {
  const aliased = reactPackageAt('node_modules/react-aliased', '19.2.0')
  expect(
    await builtPastTheCheck(
      viteRscBuild({ ...react18, ...aliased.files }, aliased.symlinks, true),
    ),
  ).toBe('built')
})

test('vite build with RSC on, React 19 at the root and an alias to React 18: fails naming the React version', async () => {
  const root19 = reactPackageAt('node_modules/react', '19.2.0')
  const error = await rejection(
    viteRscBuild(
      {
        ...root19.files,
        'node_modules/react-aliased/package.json': JSON.stringify({
          name: 'react',
          version: '18.3.1',
        }),
      },
      root19.symlinks,
      true,
    ),
  )
  expect(String(error)).toContain(
    'React Server Components (`rsc.enabled`) need React 19 or later, and this app has react@18.3.1',
  )
})

test('vite build with RSC on and React from the experimental channel (version 0.0.0-experimental-…): builds', async () => {
  const experimental = reactPackageAt(
    'node_modules/react',
    '0.0.0-experimental-1a2b3c4d-20261201',
  )
  expect(
    await builtPastTheCheck(
      viteRscBuild(experimental.files, experimental.symlinks, false),
    ),
  ).toBe('built')
})
