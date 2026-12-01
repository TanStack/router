/**
 * `@tanstack/<fw>-start/server` is server-only-marked: the marker denies it to
 * every non-exempt client importer, package modules included. A use the
 * client keeps fails the build at the import; an erased use, an unused export
 * or a type-only import builds without Start's server runtime in the client.
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { appManifest, installPackage } from '../../package-layouts'
import { solidAppConfig } from '../hydrate-pages'
import {
  rejection,
  reportedViolations,
  violationsOf,
} from '../../importProtection/start-apps'
import type { StartBundler } from '../../build-harness'
import type { TestPackage } from '../../package-layouts'

type Framework = 'react' | 'solid' | 'vue'
const frameworks: ReadonlyArray<Framework> = ['react', 'solid', 'vue']

// Start's request storage (`node:async_hooks`).
const SERVER_RUNTIME = 'AsyncLocalStorage'

const reqLib = (
  framework: Framework,
  files: (entry: string) => Record<string, string>,
): TestPackage => ({
  name: 'req-lib',
  manifest: { peerDependencies: { [`@tanstack/${framework}-start`]: '*' } },
  files: files(`@tanstack/${framework}-start`),
})

function buildWith(
  bundler: StartBundler,
  framework: Framework,
  pkg: TestPackage,
  entry: string,
  start?: Parameters<typeof buildStart>[0]['start'],
) {
  const lib = installPackage('npm', pkg)
  return buildStart({
    bundler,
    framework,
    files: { ...lib.files, 'src/entry.ts': entry },
    packageJson: appManifest([lib], {
      dependencies: {
        [`@tanstack/${framework}-start`]: '*',
        ...lib.dependency,
      },
    }),
    entry: 'src/entry.ts',
    start,
    ...(framework === 'solid' && solidAppConfig),
  })
}

describe.each(startBundlers)('%s build', (bundler: StartBundler) => {
  // Main bug: Vite ships Start's server runtime to the client, Rsbuild fails on `node:async_hooks`.
  test.each(frameworks)(
    '%s: a package module whose client use of the server entry is kept fails the build at the server entry, its trace naming the package module',
    async (framework) => {
      const pkg = reqLib(framework, (start) => ({
        'index.js': `import { getRequestHeaders } from '${start}/server'\nexport const host = () => getRequestHeaders().get('host')\n`,
      }))
      const error = await rejection(
        buildWith(
          bundler,
          framework,
          pkg,
          `import { host } from 'req-lib'\nexport const read = () => host()\n`,
        ),
      )
      // (the compiler does not read the package's import: the marked
      // server entry is its own violation, SPEC J6.6)
      const reported = violationsOf(error)
      expect(reported).not.toEqual([])
      for (const { environment, importer, trace } of reported) {
        expect(environment).toBe('client')
        expect(importer).toMatch(
          new RegExp(`/${framework}-start/dist/esm/server\\.js$`),
        )
        expect(trace.map(({ at }) => at.replace(/:.*/, ''))).toContain(
          'node_modules/req-lib/index.js',
        )
      }
    },
  )

  test.each(frameworks)(
    '%s: a package module reading the request in createIsomorphicFn().server() builds; the client runs its client side',
    async (framework) => {
      const pkg = reqLib(framework, (start) => ({
        'index.js': `import { createIsomorphicFn } from '${start}'
import { getRequestHeaders } from '${start}/server'
export const host = createIsomorphicFn()
  .server(() => getRequestHeaders().get('host'))
  .client(() => 'MARK_CLIENT_HOST')
`,
      }))
      const build = await buildWith(
        bundler,
        framework,
        pkg,
        `import { host } from 'req-lib'\nexport const read = () => host()\n`,
      )
      expect(
        (await build.client.run(`return String(entry.read())`)).result,
      ).toBe('MARK_CLIENT_HOST')
      expect(build.client.where(SERVER_RUNTIME)).toBe('nowhere')
      expect(reportedViolations(build)).toEqual([])
    },
  )

  // Main bug: Rsbuild fails on `node:async_hooks`, Vite warns four times.
  test('react: a package barrel whose unused export uses the server entry builds, with no warning', async () => {
    const pkg = reqLib('react', (start) => ({
      'index.js': `export { host } from './host.js'\nexport const SAFE = 'MARK_SAFE'\n`,
      'host.js': `import { getRequestHeaders } from '${start}/server'\nexport const host = () => getRequestHeaders().get('host')\n`,
    }))
    const build = await buildWith(
      bundler,
      'react',
      pkg,
      `import { SAFE } from 'req-lib'\nexport const read = () => SAFE\n`,
    )
    expect((await build.client.run(`return String(entry.read())`)).result).toBe(
      'MARK_SAFE',
    )
    expect(build.client.where(SERVER_RUNTIME)).toBe('nowhere')
    expect(problems(build.diagnostics).map(({ text }) => text)).toEqual([])
  })

  // `@tanstack/react-form-start`'s shape.
  test('react: a package server fn whose handler reads the request builds, with nothing of the server runtime in the client', async () => {
    const pkg = reqLib('react', (start) => ({
      'index.js': `import { createServerFn } from '${start}'
import { getRequestHeaders } from '${start}/server'
export const hostFn = createServerFn().handler(async () => getRequestHeaders().get('host'))
`,
    }))
    const build = await buildWith(
      bundler,
      'react',
      pkg,
      `import { hostFn } from 'req-lib'\nexport const read = () => typeof hostFn\n`,
    )
    expect(build.client.where(SERVER_RUNTIME)).toBe('nowhere')
    expect(reportedViolations(build)).toEqual([])
  })

  test('react: a workspace module importing only types of the server entry builds', async () => {
    const build = await buildStart({
      bundler,
      files: {
        'shared/handler.ts': `import type { RequestHandler } from '@tanstack/react-start/server'
export const describe = (h: RequestHandler<any> | null) => (h === null ? 'MARK_NONE' : 'set')
`,
        'src/entry.ts': `import { describe } from '../shared/handler'\nexport const read = () => describe(null)\n`,
      },
      entry: 'src/entry.ts',
    })
    expect((await build.client.run(`return String(entry.read())`)).result).toBe(
      'MARK_NONE',
    )
    expect(reportedViolations(build)).toEqual([])
  })
})
