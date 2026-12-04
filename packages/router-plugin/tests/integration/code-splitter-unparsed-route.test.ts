/**
 * A route module that does not parse fails a build, naming the file (SPEC
 * J2.8), also where the bundler accepts it (SWC takes `let label!: string = …`).
 */
import { expect, test } from 'vitest'
import { diagnosticsOf } from '@tanstack/compiler-test-utils/diagnostics'
import { build, head, rootRoute, ssrRenderEntry } from '../build-harness'

test.each(['vite', 'rspack', 'webpack'] as const)(
  'a route module that does not parse fails the build, naming the file (%s)',
  async (bundler) => {
    const failure = await build({
      bundler,
      env: 'ssr',
      minify: false,
      files: {
        'routes/__root.tsx': rootRoute,
        'routes/index.tsx': `${head}let label!: string = 'MARK_LABEL'
function Page() {
  return <p>MARK_COMPONENT {label}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
        'entry.ts': ssrRenderEntry,
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure, 'the build succeeded').toBeDefined()
    expect(
      diagnosticsOf(failure).some(({ text }) =>
        text.includes('routes/index.tsx'),
      ),
      String(failure),
    ).toBe(true)
  },
)
