// Rsbuild `build --watch` on the persistent cache: a rebuild that drops the
// last import of a denied file leaves its mock in the cache (Rspack keeps
// dropped modules in a watch-written cache), and the next session on the
// cache judges only the modules it holds: the import is gone, so nothing is
// reported (rebuilding the dropped mock crashed Rspack).
import { expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildEntries } from '../route-css-cases'
import type { RsbuildPlugin } from '@rsbuild/core'

const route = (body: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
${body}`

test('a session after the watch session that dropped the import reports no violation', async () => {
  /** The violations each first build and what follows it report. */
  const reports: Array<Array<string>> = [[]]
  const firstBuilds: RsbuildPlugin = {
    name: 'test:first-builds',
    setup(api) {
      api.onAfterBuild(({ isFirstCompile }) => {
        if (isFirstCompile) {
          reports.push([])
        }
      })
    },
  }
  await buildStart({
    bundler: 'rsbuild',
    builds: 2,
    start: {
      importProtection: {
        behavior: 'mock',
        onViolation: (info: { specifier: string }) => {
          reports.at(-1)!.push(info.specifier)
        },
      },
    },
    rsbuildConfig: {
      performance: { buildCache: true },
      plugins: [firstBuilds],
    },
    files: {
      ...rsbuildEntries,
      'src/routes/__root.tsx': documentRootFile,
      'src/secret.server.ts': `export const secret = 'MARK_SECRET'\n`,
      'src/routes/index.tsx': route(`import { secret } from '../secret.server'
export const Route = createFileRoute('/')({ component: () => <p>{secret}</p> })
`),
    },
    watchEdits: [
      {
        edits: {
          'src/routes/index.tsx': route(
            `export const Route = createFileRoute('/')({ component: () => <p>MARK_CLEAN</p> })\n`,
          ),
        },
      },
    ],
  })
  expect(reports[0]).toContain('../secret.server')
  expect(reports.slice(1).flat()).toEqual([])
})
