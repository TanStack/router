// An importer exempted from import protection (`ignoreImporters`, `exclude`, outside `include`)
// gets the real module of a denied file, and so do the importers of a denied file
// `excludeFiles` matches (SPEC J6.7). Mock mode.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { closeAfterAll } from '../../file-end'
import { buildStartShared, startBundlers } from '../../build-harness'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  inEnvironment,
  reportedImporters,
} from '../../importProtection/start-apps'
import { runViteClient, startBrowserProtectedDevServer } from './client-pages'
import type { Recorded } from '../../importProtection/start-apps'
import type { StartBuild, StartBundler } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const mockText = 'a safe mock'
/** `read(use)`: the real value's text, `a safe mock`, or what calling it threw. */
const readPrelude = `${describeValuePrelude}
const read = (use) => {
  try {
    return describeValue(use(), 'MARK_')
  } catch (error) {
    return 'throws: ' + String(error)
  }
}
`

afterEach(() => {
  vi.restoreAllMocks()
})

/** `src/exempt/a.ts` and `src/app/b.ts` both use the denied file, which records that it ran. */
const files = {
  'src/secret.server.ts': `;(globalThis as any).secretLoaded = 'MARK_SECRET_LOADED'
export const secret = () => 'MARK_SECRET'
`,
  'src/exempt/a.ts': `import { secret } from '../secret.server'
export const exemptRead = () => secret()
`,
  'src/app/b.ts': `import { secret } from '../secret.server'
export const otherRead = () => secret()
`,
  'src/entry.ts': `export { exemptRead } from './exempt/a'
export { otherRead } from './app/b'
`,
}

const exemptions: Array<{
  option: string
  importProtection: ImportProtectionOptions
}> = [
  {
    option: 'ignoreImporters',
    importProtection: { ignoreImporters: ['**/exempt/*.ts'] },
  },
  {
    option: 'exclude',
    importProtection: { exclude: ['src/exempt/**'] },
  },
  {
    // New bug: with `include`, a denied file outside the patterns is never mocked (KNOWN-BUGS.md).
    option: 'an importer outside include',
    importProtection: { include: ['src/app/**'] },
  },
]

/** `<environment> <file>` of each reported violation, once, sorted. */
const reportedFiles = (recorded: Recorded) =>
  [...new Set(reportedImporters(recorded))].sort()

const readScript = `${readPrelude}
return {
  exempt: read(entry.exemptRead),
  other: read(entry.otherRead),
  loaded: globalThis.secretLoaded ?? null,
}`

type Outcome = {
  exempt: string
  other: string
  loaded: unknown
  reported: Array<string>
}

function exemptionTests(outcome: () => Promise<Outcome>) {
  test('an importer that is not exempt gets the mock and is reported', async () => {
    const { other, reported } = await outcome()
    expect({ other, reported }).toEqual({
      other: mockText,
      reported: expect.arrayContaining(['client src/app/b.ts']),
    })
  })
  // Main bug: code a project exempts on purpose silently gets a mock (KNOWN-BUGS.md).
  test('the exempt importer gets the real module, and is not reported', async () => {
    const { exempt, loaded, reported } = await outcome()
    expect({ exempt, loaded, reported }).toEqual({
      exempt: 'MARK_SECRET',
      loaded: 'MARK_SECRET_LOADED',
      reported: ['client src/app/b.ts'],
    })
  })
}

describe.each(startBundlers)('%s build', (bundler) => {
  describe.each(exemptions)('$option', ({ importProtection }) => {
    let built: Promise<StartBuild> | undefined
    const openBuilt = closeAfterAll()
    const app = () =>
      (built ??= openBuilt(() =>
        buildStartShared({
          bundler,
          files,
          entry: 'src/entry.ts',
          start: {
            importProtection: { ...importProtection, behavior: 'mock' },
          },
        }),
      ))

    exemptionTests(async () => {
      const build = await app()
      const { result } = await build.client.run(readScript)
      return {
        ...(result as Omit<Outcome, 'reported'>),
        reported: reportedFiles(inEnvironment(build, 'client')),
      }
    })
  })
})

describe.each(exemptions)('vite dev: $option', ({ importProtection }) => {
  exemptionTests(async () => {
    const server = await startBrowserProtectedDevServer(files, importProtection)
    const { result } = await runViteClient(server, '/src/entry.ts', readScript)
    return {
      ...(result as Omit<Outcome, 'reported'>),
      reported: reportedFiles(server),
    }
  })
})

/** Each denied file records that it ran; the default patterns match `server-pkg`'s. */
const excludedFiles = {
  'src/vendor/secret.server.ts': `;(globalThis as any).vendorLoaded = 'MARK_VENDOR_LOADED'
export const secret = () => 'MARK_VENDOR'
`,
  'src/vendor/widget.client.ts': `;(globalThis as any).widgetLoaded = 'MARK_WIDGET_LOADED'
export const widget = () => 'MARK_WIDGET'
`,
  'node_modules/server-pkg/package.json': JSON.stringify({
    name: 'server-pkg',
    type: 'module',
    exports: { '.': './secret.server.js' },
  }),
  'node_modules/server-pkg/secret.server.js': `globalThis.packageLoaded = 'MARK_PACKAGE_LOADED'
export const secret = () => 'MARK_PACKAGE'
`,
  'src/app/vendor-user.ts': `import { secret } from '../vendor/secret.server'
export const vendorRead = () => secret()
`,
  'src/app/widget-user.ts': `import { widget } from '../vendor/widget.client'
export const widgetRead = () => widget()
`,
  'src/app/package-user.ts': `import { secret } from 'server-pkg'
export const packageRead = () => secret()
`,
  'src/entry.ts': `export { vendorRead } from './app/vendor-user'
export { widgetRead } from './app/widget-user'
export { packageRead } from './app/package-user'
`,
}

type Use = { read: string; loaded: unknown }

type ExcludedOutcome = Record<'vendor' | 'widget' | 'package', Use> & {
  reported: Array<string>
}

const excludedReadScript = `${readPrelude}
const use = (fn, loaded) => ({ read: read(fn), loaded: globalThis[loaded] ?? null })
return {
  vendor: use(entry.vendorRead, 'vendorLoaded'),
  widget: use(entry.widgetRead, 'widgetLoaded'),
  package: use(entry.packageRead, 'packageLoaded'),
}`

const realModule = (name: string): Use => ({
  read: `MARK_${name.toUpperCase()}`,
  loaded: `MARK_${name.toUpperCase()}_LOADED`,
})

const mockedModule = { read: mockText, loaded: null }

const vendorExcluded = ['**/vendor/**', '**/node_modules/**']

const vendorExcludedOptions: ImportProtectionOptions = {
  client: { excludeFiles: vendorExcluded },
  server: { excludeFiles: vendorExcluded },
}

/** One shared mock-mode build of `excludedFiles`: what an environment's uses read, and its reports. */
function excludedBuild(
  bundler: StartBundler,
  importProtection: ImportProtectionOptions,
) {
  let built: Promise<StartBuild> | undefined
  const openExcluded = closeAfterAll()
  return async (environment: 'client' | 'ssr'): Promise<ExcludedOutcome> => {
    built ??= openExcluded(() =>
      buildStartShared({
        bundler,
        files: excludedFiles,
        entry: 'src/entry.ts',
        start: {
          importProtection: { ...importProtection, behavior: 'mock' },
        },
      }),
    )
    const build = await built
    const { result: read } = await build[environment].run(excludedReadScript)
    return {
      ...(read as Omit<ExcludedOutcome, 'reported'>),
      reported: reportedFiles(
        inEnvironment(build, environment === 'ssr' ? 'server' : 'client'),
      ),
    }
  }
}

describe.each(startBundlers)('%s build: excludeFiles', (bundler) => {
  describe('custom patterns', () => {
    const outcome = excludedBuild(bundler, vendorExcludedOptions)

    test.each([
      ['client', 'client', 'vendor'],
      ['ssr', 'server', 'widget'],
    ] as const)(
      '%s: the importer of a denied file %s.excludeFiles matches gets the real module, and nothing is reported',
      async (environment, _, use) => {
        const ran = await outcome(environment)
        expect({ [use]: ran[use], reported: ran.reported }).toEqual({
          [use]: realModule(use),
          reported: [],
        })
      },
    )
  })

  describe('default patterns', () => {
    const outcome = excludedBuild(bundler, {})

    test.each([
      ['client', 'vendor', 'client src/app/vendor-user.ts'],
      ['ssr', 'widget', 'server src/app/widget-user.ts'],
    ] as const)(
      '%s: the importer of the same denied file outside the patterns gets the mock and is reported',
      async (environment, use, importer) => {
        const ran = await outcome(environment)
        expect({ [use]: ran[use], reported: ran.reported }).toEqual({
          [use]: mockedModule,
          reported: expect.arrayContaining([importer]),
        })
      },
    )
    test('client: the importer of a denied file of a dependency gets the real module, and is not reported', async () => {
      const { package: used, reported } = await outcome('client')
      expect({ package: used, reported }).toEqual({
        package: realModule('package'),
        reported: expect.not.arrayContaining([
          'client src/app/package-user.ts',
        ]),
      })
    })
  })
})

describe('vite dev: excludeFiles', () => {
  async function outcome(
    importProtection: ImportProtectionOptions,
  ): Promise<Omit<ExcludedOutcome, 'widget'>> {
    const server = await startBrowserProtectedDevServer(
      excludedFiles,
      importProtection,
    )
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      `${readPrelude}
const use = (fn, loaded) => ({ read: read(fn), loaded: globalThis[loaded] ?? null })
return { vendor: use(entry.vendorRead, 'vendorLoaded'), package: use(entry.packageRead, 'packageLoaded') }`,
    )
    return {
      ...(result as Omit<ExcludedOutcome, 'widget' | 'reported'>),
      reported: reportedFiles(server),
    }
  }

  test('custom patterns: the importer of a denied file client.excludeFiles matches gets the real module, and nothing is reported', async () => {
    const { vendor, reported } = await outcome(vendorExcludedOptions)
    expect({ vendor, reported }).toEqual({
      vendor: realModule('vendor'),
      reported: [],
    })
  })
  test('default patterns: the importer of the same denied file outside the patterns gets the mock and is reported', async () => {
    const { vendor, reported } = await outcome({})
    expect({ vendor, reported }).toEqual({
      vendor: mockedModule,
      reported: expect.arrayContaining(['client src/app/vendor-user.ts']),
    })
  })
  test('default patterns: the importer of a denied file of a dependency gets the real module, and is not reported', async () => {
    const { package: used, reported } = await outcome({})
    expect({ package: used, reported }).toEqual({
      package: realModule('package'),
      reported: expect.not.arrayContaining(['client src/app/package-user.ts']),
    })
  })
})
