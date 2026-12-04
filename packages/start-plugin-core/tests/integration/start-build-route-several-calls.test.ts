/**
 * Two `createFileRoute` calls in one route file (SPEC J2.11) fail the client
 * build at the call not bound to `Route`.
 */
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { StartBuildError, startBundlers } from '../build-harness'
import { buildStart } from '../build-start'

function build(bundler: (typeof startBundlers)[number], route: string) {
  return buildStart({
    bundler,
    files: {
      'src/routes/x.tsx': `import { createFileRoute } from '@tanstack/react-router'
${route}`,
      'src/entry.ts': `export { Route } from './routes/x'\n`,
    },
    entry: 'src/entry.ts',
  })
}

describe.each(startBundlers)('%s build', (bundler) => {
  test('a second call holding `server` fails the client build at that call', async () => {
    const error: unknown = await build(
      bundler,
      `const extra = createFileRoute('/x')({ server: { handlers: { GET: async () => new Response('MARK_SERVER_SECRET') } } })
export const Route = createFileRoute('/x')({ component: () => <p>{String(!!extra)}</p> })
`,
    ).then(
      (result) =>
        expect.fail(
          `the build succeeded; the option's text is ${result.client.where('MARK_SERVER_SECRET')} in the client bundle`,
        ),
      (e: unknown) => e,
    )
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/routes/x.tsx',
      root: error.root,
      position: { line: 2 },
    })
  })
})
