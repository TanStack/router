/**
 * A component option whose call runs a function writing module state nothing
 * else touches is split, without a warning; another reader keeps it in place.
 */
import { describe, expect, test } from 'vitest'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { build, clientMountEntry, head, routeApp } from '../build-harness'

async function buildRoute(
  bundler: 'vite' | 'rspack',
  route: string,
  groupings?: Array<Array<'loader' | 'component'>>,
  files: Record<string, string> = {},
) {
  const app = await build({
    bundler,
    env: 'client',
    minify: false,
    ...(groupings && {
      pluginOptions: { codeSplittingOptions: { defaultBehavior: groupings } },
    }),
    files: routeApp(route, {
      env: 'client',
      files: {
        'entry.ts': clientMountEntry,
        'registry.ts': 'export const registry = { count: 0 }\n',
        ...files,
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
import { registry } from '../registry'
${decls}
export const Route = createFileRoute('/')({
${options}
})
`

describe.each(['vite', 'rspack'] as const)('a %s build', (bundler) => {
  test.each([
    [
      'is declared in a `const`, writing a member of a `const`',
      'const seen = { n: 0 }\nconst C = memo(function Page() { seen.n++; return <p>MARK_PAGE{seen.n}</p> })',
      '  component: C,',
      'MARK_PAGE1',
    ],
    [
      'is named, writing a member of a `const`',
      'const seen = { n: 0 }\nfunction Page() { seen.n++; return <p>MARK_PAGE{seen.n}</p> }',
      '  component: memo(Page),',
      'MARK_PAGE1',
    ],
  ])(
    'splits a component whose call runs a function that %s nothing else touches',
    async (_, decls, options, text) => {
      const r = await buildRoute(bundler, route(decls, options))
      expect(r.where).toBe('lazy')
      expect(r.text).toBe(text)
      expectNoDiagnostic(r.reported, {
        severity: 'warning',
        file: 'routes/index.tsx',
        root: r.root,
      })
    },
  )

  test('keeps a value assigning a `let` that a module two chunks share reads in place', async () => {
    const r = await buildRoute(
      bundler,
      `${head}let n = 1
export const Route = createFileRoute('/')({
  loader: () => flags,
  component: (n = 5, () => <p>MARK_PAGE{String(flags)}</p>),
})
const flags = [n]
`,
      [['loader'], ['component']],
    )
    expect(r.where).toBe('eager')
    expect(r.text).toBe('MARK_PAGE5')
  })
})
