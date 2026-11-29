// Apps whose client reaches a denied module only through an import the compiler does not decide
// alone, built with protection on and off: off shows whether the bundler keeps `MARK_DB`.
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { reportedViolations } from '../../importProtection/start-apps'
import { slug } from './hosts'
import { lateImport } from './late-import'
import type { StartBundler } from '../../build-harness'

export const db = {
  'src/db.server.ts': `;(globalThis as Record<string, unknown>).connected = 'MARK_DB'
export interface User {
  name: string
}
export const secret = 'MARK_SECRET'
`,
}

/** A package `dep` of `files`. */
export const dep = (
  files: Record<string, string>,
  manifest: Record<string, unknown> = {},
) => ({
  'node_modules/dep/package.json': JSON.stringify({
    name: 'dep',
    version: '1.0.0',
    type: 'module',
    main: 'index.js',
    ...manifest,
  }),
  ...Object.fromEntries(
    Object.entries(files).map(([file, code]) => [
      `node_modules/dep/${file}`,
      code,
    ]),
  ),
})

/** A file of `dep` with the server-only marker and an initializer. */
export const marked = `import '@tanstack/react-start/server-only'
globalThis.connected = 'MARK_DB'
export const secret = 'MARK_SECRET'
`

export interface KeptCase {
  name: string
  files: Record<string, string>
  /** Code another plugin adds at the top of `src/late.js`. */
  late?: string
  verbatim?: boolean
}

/** A build of `c`: the client importers that failed it (null when it built), and whether `MARK_DB` shipped. */
export async function outcome(
  bundler: StartBundler,
  c: KeptCase,
  enabled: boolean,
): Promise<{ failedAt: Array<string> | null; shipped: boolean }> {
  const late = c.late === undefined ? null : lateImport(c.late)
  const files = {
    ...c.files,
    ...(c.verbatim && {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { verbatimModuleSyntax: true },
      }),
    }),
  }
  try {
    const build = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: {
        importProtection: enabled ? { behavior: 'error' } : { enabled: false },
      },
      ...(bundler === 'vite'
        ? { viteConfig: late?.viteConfig }
        : {
            rsbuildConfig: {
              ...late?.rsbuildConfig,
              ...(c.verbatim && {
                tools: {
                  swc: { jsc: { transform: { verbatimModuleSyntax: true } } },
                },
              }),
            },
          }),
    })
    return {
      failedAt: null,
      shipped: build.client.where('MARK_DB') !== 'nowhere',
    }
  } catch (error) {
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    return {
      failedAt: reportedViolations(error)
        .filter((v) => v.environment === 'client')
        .map((v) => v.importer.replace(/:\d+(:\d+)?$/, '')),
      shipped: false,
    }
  }
}

/** A path of the case `name` in a shared app: under `src/<case>/`, the package as `dep-<case>`. */
export const inCase = (name: string, file: string) =>
  file
    .replace(/^src\//, `src/${slug(name)}/`)
    .replace(/^node_modules\/dep\//, `node_modules/dep-${slug(name)}/`)

/**
 * `outcome` of each of `cases` from shared apps (`inCase`): error mode in two apps, the refusing
 * cases' and the allowed cases' (a build fails as a whole; `refused`: every violation of the
 * first), mock mode and protection off in one app each.
 */
export async function outcomesOfCases(
  bundler: StartBundler,
  cases: Array<KeptCase & { on: Array<string> | null }>,
): Promise<{
  of: (i: number) => {
    failedAt: Array<string> | null
    mocked: { reported: Array<string>; shipped: boolean }
    offShipped: boolean
  }
  refused: Array<string>
}> {
  const caseFiles = (i: number) => {
    const c = cases[i]!
    if (c.verbatim) {
      throw new Error(`${c.name}: a verbatim case needs an app of its own`)
    }
    return Object.fromEntries(
      Object.entries(c.files).map(([file, text]) => [
        inCase(c.name, file),
        text
          .replaceAll('MARK_DB', `MARK_DB_${i}_`)
          .replace(/(['"])dep\1/g, `$1dep-${slug(c.name)}$1`),
      ]),
    )
  }
  const appOf = (of: Array<number>): Record<string, string> => ({
    ...Object.assign({}, ...of.map(caseFiles)),
    'src/entry.ts': of
      .map((i) => `export * as c${i} from './${slug(cases[i]!.name)}/entry'\n`)
      .join(''),
  })
  const late = lateImport(
    Object.fromEntries(
      cases.flatMap((c) =>
        c.late === undefined ? [] : [[slug(c.name), c.late]],
      ),
    ),
  )
  const build = (
    of: Array<number>,
    importProtection: Record<string, unknown>,
  ) =>
    buildStart({
      bundler,
      files: appOf(of),
      entry: 'src/entry.ts',
      start: { importProtection },
      ...(bundler === 'vite'
        ? { viteConfig: late.viteConfig }
        : { rsbuildConfig: late.rsbuildConfig }),
    })
  const clientImporters = (
    violations: Parameters<typeof reportedViolations>[0],
  ) => [
    ...new Set(
      reportedViolations(violations)
        .filter((v) => v.environment === 'client')
        .map((v) => v.importer.replace(/:\d+(:\d+)?$/, '')),
    ),
  ]
  /** An error-mode build's client importers and every violation (sorted, duplicates kept); null when it built. */
  const errorBuild = (of: Array<number>) =>
    of.length === 0
      ? Promise.resolve(null)
      : build(of, { behavior: 'error' }).then(
          () => null,
          (error: unknown) => {
            if (!(error instanceof StartBuildError)) {
              throw error
            }
            return {
              client: clientImporters(error).sort(),
              all: reportedViolations(error)
                .map(
                  (v) =>
                    `${v.environment} ${v.importer.replace(/:\d+(:\d+)?$/, '')}`,
                )
                .sort(),
            }
          },
        )
  const all = cases.map((_, i) => i)
  const refusing = all.filter((i) => cases[i]!.on !== null)
  const allowed = all.filter((i) => cases[i]!.on === null)
  const refusal = await errorBuild(refusing)
  const allowedFailure = (await errorBuild(allowed))?.all ?? null
  const mocked = await build(all, { behavior: 'mock', mockAccess: 'off' })
  const mockReported = clientImporters(mocked)
  const off = await build(all, { enabled: false })
  const own = (i: number) => (file: string) =>
    file.startsWith(`src/${slug(cases[i]!.name)}/`) ||
    file.startsWith(`node_modules/dep-${slug(cases[i]!.name)}/`)
  return {
    of: (i) => {
      const failedAt = (refusal?.client ?? []).filter(own(i))
      return {
        failedAt:
          cases[i]!.on === null
            ? allowedFailure
            : failedAt.length > 0
              ? failedAt
              : null,
        mocked: {
          reported: mockReported.filter(own(i)),
          shipped: mocked.client.where(`MARK_DB_${i}_`) !== 'nowhere',
        },
        offShipped: off.client.where(`MARK_DB_${i}_`) !== 'nowhere',
      }
    },
    refused: refusal?.all ?? [],
  }
}
