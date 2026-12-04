// What Start's Rsbuild dev server prints (SPEC G5, §5.7): a warning of a
// compilation a newer one replaced is printed with the newer one, once in a
// report.
import { expect, test } from 'vitest'
import {
  diagnosticsOf,
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { routerFile } from '../../request-probe'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { RsbuildPlugin } from '@rsbuild/core'

/** The warnings of every report Rsbuild prints (`onDevCompileDone`). */
function recordPrinted(): {
  plugin: RsbuildPlugin
  printed: Array<Array<Diagnostic>>
} {
  const printed: Array<Array<Diagnostic>> = []
  return {
    printed,
    plugin: {
      name: 'test:printed-warnings',
      setup(api) {
        api.onDevCompileDone(({ stats }) => {
          const all = 'stats' in stats ? stats.stats : [stats]
          printed.push(
            all.flatMap((one) =>
              diagnosticsOf(
                one.toJson({ all: false, warnings: true }).warnings ?? [],
                'warning',
              ),
            ),
          )
        })
      },
    },
  }
}

const serverParam = `import { createMiddleware } from '@tanstack/react-start'
export const requireRole = (role: string) =>
  createMiddleware().server(async ({ next }) => {
    if (role === 'none') {
      throw new Error('no')
    }
    return next()
  })
`

test('a cold start without the route tree prints the warnings of the first client compile, once in a report', async () => {
  const { plugin, printed } = recordPrinted()
  const server = await startRsbuildStartDevServer({
    start: { importProtection: { behavior: { dev: 'mock' } } },
    config: { plugins: [plugin] },
    files: {
      'src/router.ts': routerFile('@tanstack/react-router'),
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../secret.server'
import { requireRole } from '../role'
export const Route = createFileRoute('/')({
  component: () => <p>{String(secret)}{String(requireRole)}</p>,
})
`,
      'src/secret.server.ts': `export const secret = 'MARK_SECRET'\n`,
      'src/role.ts': serverParam,
      'src/entry.ts': `import './router'\n`,
    },
  })
  await server.settle()
  const last = printed.at(-1) ?? []
  // The mocked import, and the compiler's warning of the client compile
  expectDiagnostic(last, {
    severity: 'warning',
    file: 'src/routes/index.tsx',
    root: server.root,
    times: 1,
  })
  expectDiagnostic(last, {
    severity: 'warning',
    file: 'src/role.ts',
    root: server.root,
    times: 1,
  })

  const before = printed.length
  await server.edit({ 'src/entry.ts': `import './router'\n// edited\n` })
  await server.settle()
  for (const report of printed.slice(before)) {
    for (const file of ['src/routes/index.tsx', 'src/role.ts']) {
      expect(
        findDiagnostics(report, {
          severity: 'warning',
          file,
          root: server.root,
        }).length,
      ).toBeLessThanOrEqual(1)
    }
  }
})

test('a dev server restarted on the persistent cache prints the warnings of the modules it restored', async () => {
  const { plugin, printed } = recordPrinted()
  const first = await startRsbuildStartDevServer({
    config: { plugins: [plugin], performance: { buildCache: true } },
    files: {
      'src/role.ts': serverParam,
      'src/entry.ts': `import { requireRole } from './role'\nexport const role = requireRole\n`,
    },
  })
  await first.settle()
  const role = (report: Array<Diagnostic>) =>
    findDiagnostics(report, {
      severity: 'warning',
      file: 'src/role.ts',
      root: first.root,
    }).length
  expect(role(printed.at(-1) ?? [])).toBe(1)
  await first.stop()
  const before = printed.length
  const server = await first.restart()
  await server.settle()
  expect(printed.length).toBeGreaterThan(before)
  expect(role(printed.at(-1) ?? [])).toBe(1)
})
