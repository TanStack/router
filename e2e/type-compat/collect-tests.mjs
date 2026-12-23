/**
 * Copies the packages' type tests into `tests/`, so that `pnpm deploy` takes
 * them into the installed copy. They are written against the public package
 * names; inside a package, `paths` in its tsconfig points that name at `src`.
 */
import { cpSync, globSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

const packagesDir = path.resolve('../../packages')
const testsDir = path.resolve('tests')

/**
 * Which packages' type tests run in one program. React, Solid and Vue Router
 * augment `@tanstack/router-core` in different ways, so a program can contain
 * at most one of them, like an app. `core` contains none. React Start augments
 * React Router's loader context, so its tests are separate from the router's.
 */
const groups = {
  core: [
    'router-core',
    'start-client-core',
    'start-fn-stubs',
    'start-server-core',
  ],
  react: ['arktype-adapter', 'react-router', 'valibot-adapter', 'zod-adapter'],
  'react-start': ['react-start-client'],
  solid: ['solid-router', 'solid-start-client'],
  vue: ['vue-router'],
}

/** Type tests of things a package does not export. */
const internalTests = new Set([
  'start-client-core/src/tests/internalTypes.test-d.ts',
  'start-server-core/tests/serverRoute.test-d.ts',
])

rmSync(testsDir, { recursive: true, force: true })

for (const [group, packages] of Object.entries(groups)) {
  for (const name of packages) {
    const files = globSync(`${name}/{tests,src/tests}/**/*.test-d.{ts,tsx}`, {
      cwd: packagesDir,
    }).filter((file) => !internalTests.has(file.split(path.sep).join('/')))
    if (files.length === 0) {
      throw new Error(`No type tests found in packages/${name}`)
    }
    for (const file of files) {
      const source = path.join(packagesDir, file)
      if (/from '\.{1,2}\//.test(readFileSync(source, 'utf8'))) {
        throw new Error(
          `packages/${file} has a relative import, so it cannot run against the published package. Import the package by its name, or list the file in internalTests in e2e/type-compat/collect-tests.mjs.`,
        )
      }
      const target = path.join(testsDir, group, file)
      mkdirSync(path.dirname(target), { recursive: true })
      cpSync(source, target)
    }
  }
}

// An app with file-based routes. It has a program of its own, because its
// generated route tree augments `@tanstack/react-router`.
const fileRoutes = path.join(testsDir, 'file-routes')
cpSync(
  path.join(packagesDir, 'router-generator/tests/generator/nested'),
  fileRoutes,
  { recursive: true, filter: (file) => !file.endsWith('routeTree.gen.ts') },
)
cpSync(
  path.join(fileRoutes, 'routeTree.snapshot.ts'),
  path.join(fileRoutes, 'routeTree.gen.ts'),
)
