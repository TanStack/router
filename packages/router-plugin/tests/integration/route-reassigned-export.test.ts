/**
 * A route file whose `Route` export is assigned again is refused in a build
 * that erases server options (`deleteNodes`): the compiler cannot tell which
 * options the export ends up with, so it would ship them to the client. The
 * error is at the write; every shape of write is refused alike.
 */
import { describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { BuildError } from '@tanstack/compiler-test-utils/build-harness'
import { build, routeApp, routeHead } from '../build-harness'
import type { RouterPluginOptions } from '../build-harness'

const files = {
  'page.tsx': `${routeHead()}export const page = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })\n`,
}
const options = `{ server: { handlers: { GET: () => 'MARK_SECRET' } }, component: () => <p>MARK_PAGE</p> }`

const reassigned = `${routeHead()}import { page } from '../page'
export let Route = createFileRoute('/')(${options})
Route = page
`

const erasing: RouterPluginOptions = {
  codeSplittingOptions: { deleteNodes: ['server'] },
}

async function refusal(bundler: 'vite' | 'webpack' | 'rspack', route: string) {
  const failure = await build({
    bundler,
    env: 'client',
    minify: false,
    files: routeApp(route, { env: 'client', files }),
    pluginOptions: erasing,
  }).then(
    () => expect.fail('the build succeeded'),
    (error: unknown) => error,
  )
  expect(failure).toBeInstanceOf(BuildError)
  return diagnosticsOf(failure)
}

describe.each(['vite', 'webpack', 'rspack'] as const)('%s', (bundler) => {
  test('a reassigned Route export fails a build erasing server options, at the write', async () => {
    expectDiagnostic(await refusal(bundler, reassigned), {
      severity: 'error',
      file: 'routes/index.tsx',
      position: diagnosticPosition(reassigned, 'Route = page'),
    })
  })
})

describe('vite', () => {
  test.each([
    {
      name: 'declared without a value, assigned the route',
      route: `${routeHead()}let Route
Route = createFileRoute('/')(${options})
export { Route }
`,
      at: "Route = createFileRoute('/')",
    },
    {
      name: 'assigned in a function',
      route: `${routeHead()}import { page } from '../page'
export let Route = createFileRoute('/')(${options})
export function usePage() {
  Route = page
}
`,
      at: 'Route = page',
    },
    {
      name: 'assigned by destructuring',
      route: `${routeHead()}import { page } from '../page'
export let Route = createFileRoute('/')(${options})
;[Route] = [page]
`,
      at: 'Route] = [page]',
    },
  ])('a Route export $name is refused at the write', async ({ route, at }) => {
    expectDiagnostic(await refusal('vite', route), {
      severity: 'error',
      file: 'routes/index.tsx',
      position: diagnosticPosition(route, at),
    })
  })

  test('a build erasing nothing builds a reassigned Route export as written, unsplit, and says so at the write', async () => {
    const app = await build({
      bundler: 'vite',
      minify: false,
      files: routeApp(reassigned, { files }),
    })
    expect(
      (
        await app.run(
          `return await entry.render(entry.Route.options.component)`,
        )
      ).result,
    ).toContain('MARK_PAGE')
    const warning = expectDiagnostic(
      [...app.warnings, ...app.consoleMessages],
      {
        severity: 'warning',
        file: 'routes/index.tsx',
        position: diagnosticPosition(reassigned, 'Route = page'),
      },
    )
    expect(warning.text).toContain('it is not code-split')
  })
})
