/**
 * A package's `'use client'` widget that only a server component renders,
 * importing a server-only-marked module of its package, on Rsbuild with RSC.
 * Rspack's RSC client references are the widget's only importer. Import
 * protection does not check the package, so the compiler does not read the
 * widget's import and the marked module is its own violation, reported in a
 * mock build and in dev. Exempting the widget with `ignoreImporters` makes the
 * compiler read its import: the widget gets the real module and nothing is
 * reported. When an exempt app module also imports the marked module, the
 * `error` build fails, its report locating the widget's import.
 */
import { describe, expect, test } from 'vitest'
import { diagnosticPosition } from '@tanstack/compiler-test-utils/diagnostics'
import {
  packageWidgetApp,
  packageWidgetMixedApp,
  summary,
} from './rsc-use-client-app'
import {
  openRscPage,
  startRscRsbuildDevServer,
  startRscRsbuildPreviewServer,
} from './rsc-serial'
import type { Violation } from './rsc-use-client-app'

function protection(options: Record<string, unknown>) {
  const violations: Array<Violation> = []
  return {
    violations,
    start: {
      importProtection: {
        ...options,
        onViolation: (info: Violation) => {
          violations.push(info)
        },
      },
    },
  }
}

describe('Rsbuild build with RSC', () => {
  test.for<[string, Record<string, unknown>]>([
    [
      'ignoreImporters on the widget',
      { ignoreImporters: ['**/audit-lib/widget.jsx'] },
    ],
  ])(
    '%s gives the widget the real module, nothing reported',
    async ([_, options]) => {
      const { violations, start } = protection({
        behavior: 'error',
        ...options,
      })
      const server = await startRscRsbuildPreviewServer({
        start,
        files: packageWidgetApp,
      })
      const page = await openRscPage(server, '/c')
      await page
        .locator('[data-testid=widget]', { hasText: /MARK_SECRET/ })
        .waitFor()
      expect(summary(violations)).toEqual([])
    },
  )

  test('mock: the widget and a route component reading the mock through a package barrel: the marked module is reported', async () => {
    const { violations, start } = protection({
      behavior: 'mock',
      mockAccess: 'off',
    })
    await startRscRsbuildPreviewServer({
      start,
      files: packageWidgetMixedApp,
    })
    expect(summary(violations)).toEqual([
      'client marker secret.js -> node_modules/audit-lib/secret.js',
    ])
  })
})

describe('Rsbuild build with RSC, an exempt importer of the marked module beside the widget', () => {
  test("the build fails at the marked module, its report locating the widget's import", async () => {
    const { start } = protection({
      behavior: 'error',
      exclude: ['src/admin.ts'],
    })
    const built = await startRscRsbuildPreviewServer({
      start,
      files: {
        ...packageWidgetApp,
        'node_modules/audit-lib/package.json': JSON.stringify({
          name: 'audit-lib',
          version: '1.0.0',
          type: 'module',
          peerDependencies: { '@tanstack/react-start': '*' },
          exports: { './widget': './widget.jsx', './secret': './secret.js' },
        }),
        'src/admin.ts': `import { secret } from 'audit-lib/secret'\nexport const admin = () => secret()\n`,
        'src/routes/c.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { admin } from '../admin'
import { getC } from '../c/page'
export const Route = createFileRoute('/c')({
  loader: async () => ({ tree: await getC() }),
  component: Page,
})
function Page() {
  return <main data-testid="main">{String(admin())}{Route.useLoaderData().tree}</main>
}
`,
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(built).toBeInstanceOf(AggregateError)
    const text = (built as AggregateError).errors.map(String).join('\n')
    const { line, column } = diagnosticPosition(
      packageWidgetApp['node_modules/audit-lib/widget.jsx'],
      "'./secret.js'",
    )
    expect(text).toContain(
      `node_modules/audit-lib/widget.jsx:${line}:${column}`,
    )
  })
})

describe('Rsbuild dev with RSC', () => {
  test('the widget is served the mock, and the marked file is reported', async () => {
    const { violations, start } = protection({ mockAccess: 'off' })
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: packageWidgetApp,
    })
    const page = await openRscPage(server, '/c')
    await page
      .locator('[data-testid=root]', { hasText: /SERVER_ROOT/ })
      .waitFor()
    expect(summary(violations)).toEqual([
      'client marker secret.js -> node_modules/audit-lib/secret.js',
    ])
  })
})
