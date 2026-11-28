/**
 * A call whose result is a route option's value holds the functions it is
 * handed (R152): a wrapped component (`memo(Page)`) is split even when it
 * reads state the loader writes, without a warning.
 */
import { describe, expect, test } from 'vitest'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { build, clientMountEntry, head, routeApp } from '../build-harness'

async function buildRoute(bundler: 'vite' | 'rspack', route: string) {
  const app = await build({
    bundler,
    env: 'client',
    minify: false,
    files: routeApp(route, {
      env: 'client',
      files: {
        'entry.ts': clientMountEntry,
        'hoc.ts':
          'export function observer<T>(c: T): T { return c }\nexport function withAuth<T>(c: T): T { return c }\n',
      },
    }),
  })
  const reported = [...app.warnings, ...app.consoleMessages]
  try {
    const run = await app.run(
      'await entry.mount(entry.Route.options.component)',
    )
    return {
      where: app.where('MARK_PAGE'),
      text: (run.html as string).replace(/<[^>]*>/g, ''),
      reported,
      root: app.root,
    }
  } finally {
    await app.dispose()
  }
}

const route = (decls: string, options: string) =>
  `${head}import { memo } from 'react'
import { observer, withAuth } from '../hoc'
const seen = new Set<number>()
${decls}
export const Route = createFileRoute('/')({
  loader: () => {
    seen.add(1)
  },
${options}
})
`

describe.each(['vite', 'rspack'] as const)('a %s build', (bundler) => {
  test('splits a component in `memo` through a `const` reading state the loader writes', async () => {
    const r = await buildRoute(
      bundler,
      route(
        'function Page() { return <p>MARK_PAGE{seen.size}</p> }\nconst P = memo(Page)',
        '  component: P,',
      ),
    )
    expect(r.where).toBe('lazy')
    expect(r.text).toBe('MARK_PAGE0')
    expectNoDiagnostic(r.reported, {
      severity: 'warning',
      file: 'routes/index.tsx',
      root: r.root,
    })
  })
})
