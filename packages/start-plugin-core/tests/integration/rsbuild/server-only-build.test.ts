/**
 * `rsbuild build --environment ssr`: the server environment without the
 * client. The server answers the server functions the client build calls and
 * links the client's files, so the build fails, as on Vite, instead of
 * emitting a server that answers no client call and renders no page.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { documentRootFile, routerFile } from '../../request-probe'

test('a build of the server environment alone fails', async () => {
  const error = await buildStart({
    bundler: 'rsbuild',
    files: {
      'src/router.tsx': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
const greet = createServerFn().handler(async () => 'MARK_GREET')
export const Route = createFileRoute('/')({
  loader: () => greet(),
  component: () => <p>{Route.useLoaderData()}</p>,
})
`,
      'src/entry.ts': `export {}\n`,
    },
    entry: 'src/entry.ts',
    rsbuildEnvironments: ['ssr'],
  }).then(
    () => expect.fail('the build succeeded'),
    (e: unknown) => e,
  )
  if (!(error instanceof StartBuildError)) {
    throw error
  }
  expectDiagnostic(error.diagnostics, { severity: 'error' })
})
