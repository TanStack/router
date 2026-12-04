/**
 * One production build of several one-route apps (`routeApp` form) for rows
 * that only run their case: case `i` at `routes/c<i>.tsx` and `c<i>/`, its
 * entry imported on demand, run in a process or page of its own. When the
 * shared build fails, each case builds alone so each row fails with its own
 * error. Not for what ships where: that needs a build per case.
 */
import { afterAll } from 'vitest'
import { buildShared, rootRoute } from './build-harness'
import type { BuildResult } from '@tanstack/compiler-test-utils/build-harness'

export interface BatchCase {
  name: string
  /** One `createFileRoute('/')`. */
  route: string
  entry: string
  files?: Record<string, string>
}

export interface CaseApp {
  run: BuildResult['run']
}

type BuildOptions = Omit<Parameters<typeof buildShared>[0], 'files'> & {
  root?: string
}

function caseFiles(c: BatchCase, i: number): Record<string, string> {
  const id = `c${i}`
  if (c.route.split("createFileRoute('/')").length !== 2) {
    throw new Error(`batch case "${c.name}": one createFileRoute('/') expected`)
  }
  const toRoute = (text: string) =>
    text.replaceAll(/(['"])\.\/routes\/index\1/g, `$1../routes/${id}$1`)
  const files: Record<string, string> = {
    [`routes/${id}.tsx`]: c.route
      .replace("createFileRoute('/')", `createFileRoute('/${id}')`)
      .replaceAll(
        /(from\s+|import\(\s*|require\(\s*)(['"])\.\.\//g,
        `$1$2../${id}/`,
      ),
    [`${id}/entry.ts`]: toRoute(c.entry),
  }
  for (const [name, text] of Object.entries(c.files ?? {})) {
    files[`${id}/${name}`] = toRoute(text)
  }
  return files
}

function buildCases(
  options: BuildOptions,
  cases: ReadonlyArray<BatchCase>,
): Promise<BuildResult> {
  const { root = rootRoute, ...rest } = options
  const files: Record<string, string> = { 'routes/__root.tsx': root }
  cases.forEach((c, i) => Object.assign(files, caseFiles(c, i)))
  files['entry.ts'] = cases
    .map((_, i) => `export const c${i} = () => import('./c${i}/entry')\n`)
    .join('')
  return buildShared({ ...rest, files })
}

const runCase =
  (app: BuildResult, i: number): BuildResult['run'] =>
  (script = '') =>
    app.run(
      `const caseEntry = await entry.c${i}()\nreturn await (async (entry) => { ${script} })(caseEntry)`,
    )

type Group =
  | { shared: BuildResult }
  | { error: unknown; alone: Array<Promise<BuildResult>> }

/**
 * `add(c)` at describe level returns the row's getter; the build starts at
 * the first row's call and is disposed of when the file ends.
 */
export function batchCases(
  options: BuildOptions,
): (c: BatchCase) => () => Promise<CaseApp> {
  const cases: Array<BatchCase> = []
  let group: Promise<Group> | undefined
  afterAll(async () => {
    const built = await group
    const apps = built && ('shared' in built ? [built.shared] : built.alone)
    for (const app of apps ?? []) {
      await (await Promise.resolve(app).catch(() => undefined))?.dispose()
    }
  })
  const built = () =>
    (group ??= buildCases(options, cases).then(
      (shared): Group => ({ shared }),
      async (error: unknown): Promise<Group> => {
        const alone: Array<Promise<BuildResult>> = []
        for (const c of cases) {
          const app = buildCases(options, [c])
          await app.catch(() => undefined)
          alone.push(app)
        }
        return { error, alone }
      },
    ))
  return (c) => {
    if (group) {
      throw new Error(`batch case "${c.name}" added after its group built`)
    }
    const i = cases.push(c) - 1
    return async () => {
      const result = await built()
      if ('shared' in result) {
        return { run: runCase(result.shared, i) }
      }
      const outcomes = await Promise.allSettled(result.alone)
      if (outcomes.every((outcome) => outcome.status === 'fulfilled')) {
        throw new Error(
          `the shared ${options.bundler} build of ${cases.length} cases failed, and every case builds alone`,
          { cause: result.error },
        )
      }
      return { run: runCase(await result.alone[i]!, 0) }
    }
  }
}
