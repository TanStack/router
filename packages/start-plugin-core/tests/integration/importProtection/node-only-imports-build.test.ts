/**
 * Builds with a client import of a package the client cannot resolve (SPEC
 * J6.1): a type-only remainder is erased, a kept import fails in the bundler's
 * own resolution, and a specifier rule denying the package judges it.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  rejection,
  reportedViolations,
} from '../../importProtection/start-apps'
import {
  aliasedReexport,
  deniedPackage,
  keptWhole,
  nodeOnlyMark,
  nodeOnlyPackage,
  typeRemainder,
  valueRemainder,
} from './node-only-imports-cases'
import { importersIn, secretServerModule } from './hosts'
import type { Plugin } from 'vite'
import type { StartBuildError, StartBundler } from '../../build-harness'

// Rsbuild reads `verbatimModuleSyntax` from its SWC options, not `tsconfig.json`.
const verbatim: Record<
  StartBundler,
  Pick<Parameters<typeof buildStart>[0], 'files' | 'rsbuildConfig'>
> = {
  vite: {
    files: {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { verbatimModuleSyntax: true },
      }),
    },
  },
  rsbuild: {
    files: {},
    rsbuildConfig: {
      tools: { swc: { jsc: { transform: { verbatimModuleSyntax: true } } } },
    },
  },
}

/** No violation, and not Rolldown's "Errored while resolving" of Start's compile. */
function expectBundlerFailure(error: StartBuildError) {
  expect({
    violations: error.violations.length,
    failedInCompile: /Errored while resolving/.test(String(error.message)),
  }).toEqual({ violations: 0, failedInCompile: false })
}

describe.each(startBundlers)('%s build', (bundler) => {
  test('an import the client keeps only as a type builds, with none of the package in the client', async () => {
    const built = await buildStart({
      bundler,
      files: { ...nodeOnlyPackage, 'src/entry.ts': typeRemainder },
      entry: 'src/entry.ts',
    })
    expect({
      packageCode: built.client.where(nodeOnlyMark),
      show: (await built.client.run('return typeof entry.show')).result,
      violations: built.violations.length,
    }).toEqual({ packageCode: 'nowhere', show: 'function', violations: 0 })
  })

  test('with verbatimModuleSyntax the import stays, and the build fails in the bundler', async () => {
    const { files, ...config } = verbatim[bundler]
    expectBundlerFailure(
      await rejection(
        buildStart({
          bundler,
          files: {
            ...nodeOnlyPackage,
            ...files,
            'src/entry.ts': typeRemainder,
          },
          entry: 'src/entry.ts',
          ...config,
        }),
      ),
    )
  })

  test('an import the client keeps whole fails the build in the bundler', async () => {
    expectBundlerFailure(
      await rejection(
        buildStart({
          bundler,
          files: { ...nodeOnlyPackage, 'src/entry.ts': keptWhole },
          entry: 'src/entry.ts',
        }),
      ),
    )
  })

  test('a specifier rule denying the package judges the kept import: mock mode serves the mock and reports the importer', async () => {
    const built = await buildStart({
      bundler,
      files: { ...nodeOnlyPackage, 'src/entry.ts': valueRemainder },
      entry: 'src/entry.ts',
      start: { importProtection: { ...deniedPackage, behavior: 'mock' } },
    })
    const { result } = await built.client.run(
      `${describeValuePrelude}return describeValue(entry.show(), ${JSON.stringify(nodeOnlyMark)})`,
    )
    expect({
      packageCode: built.client.where(nodeOnlyMark),
      show: result,
      reported: importersIn(built, 'client'),
    }).toEqual({
      packageCode: 'nowhere',
      show: 'a safe mock',
      reported: ['src/entry.ts'],
    })
  })

  test('a specifier rule denying the package judges a re-export under another name: mock mode serves the mock under that name', async () => {
    const built = await buildStart({
      bundler,
      files: { ...nodeOnlyPackage, 'src/entry.ts': aliasedReexport },
      entry: 'src/entry.ts',
      start: { importProtection: { ...deniedPackage, behavior: 'mock' } },
    })
    const { result } = await built.client.run(
      `${describeValuePrelude}return [entry.read(), entry.version].map((value) => describeValue(value, ${JSON.stringify(nodeOnlyMark)}))`,
    )
    expect({
      packageCode: built.client.where(nodeOnlyMark),
      values: result,
      reported: importersIn(built, 'client'),
    }).toEqual({
      packageCode: 'nowhere',
      values: ['a safe mock', 'a safe mock'],
      reported: ['src/entry.ts'],
    })
  })

  test('a specifier rule denying the package judges the kept import: error mode fails the build, naming the importer', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: { ...nodeOnlyPackage, 'src/entry.ts': valueRemainder },
        entry: 'src/entry.ts',
        start: { importProtection: { ...deniedPackage, behavior: 'error' } },
      }),
    )
    expect(importersIn(error, 'client')).toEqual(['src/entry.ts'])
  })
})

/** Throws on the client's first `#secret` resolution (the compile's), then resolves it to the denied file. */
function throwsOnceForSecret(): Plugin {
  let root = ''
  let thrown = false
  return {
    name: 'app:throws-once-for-secret',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
    },
    resolveId(source) {
      if (source !== '#secret' || this.environment.name !== 'client') {
        return null
      }
      if (!thrown) {
        thrown = true
        throw new Error('the resolver failed')
      }
      return path.join(root, 'src/secret.server.ts')
    },
  }
}

describe('vite build', () => {
  test('a denied file behind an import the compile could not resolve is still denied when the bundler loads it', async () => {
    const error = await rejection(
      buildStart({
        files: {
          'src/secret.server.ts': secretServerModule,
          'src/entry.ts': `import { secret } from '#secret'
export const read = () => secret()
`,
        },
        entry: 'src/entry.ts',
        viteConfig: { plugins: [throwsOnceForSecret()] },
        start: { importProtection: { behavior: 'error' } },
      }),
    )
    expect(
      reportedViolations(error).map(({ environment }) => environment),
    ).toContain('client')
  })
})
