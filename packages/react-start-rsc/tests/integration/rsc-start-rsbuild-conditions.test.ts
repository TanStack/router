/**
 * Import protection judges the file the bundle contains in Rsbuild's RSC
 * layer, which resolves with `react-server` (SPEC J6.1, J6.3, J4.3), not
 * the file another environment's conditions name. `#where` maps
 * `react-server` to a server file, `#leak`/`#leakMarked` to client files.
 */
import { describe, expect, test } from 'vitest'
import {
  startRscDevServer,
  startRscRsbuildDevServer,
  startRscRsbuildPreviewServer,
} from './rsc-serial'

interface Violation {
  env: string
  type: string
  specifier: string
  resolved?: string
}

const packageJson = (imports: Record<string, unknown>) =>
  JSON.stringify({ name: 'app', private: true, type: 'module', imports })

const whereFiles = {
  'src/where/server.ts': `export const where = () => 'MARK_SERVER'\n`,
  'src/where/where.client.ts': `export const where = () => 'MARK_CLIENT_FILE'\n`,
  'src/where/marked.ts': `import '@tanstack/react-start/client-only'
export const where = () => 'MARK_CLIENT_MARKED'
`,
}
const whereImports = {
  '#where': {
    'react-server': './src/where/server.ts',
    default: './src/where/where.client.ts',
  },
  '#whereMarked': {
    'react-server': './src/where/server.ts',
    default: './src/where/marked.ts',
  },
}

const leakFiles = {
  'src/leak/leak.client.ts': `export const leak = () => 'MARK_LEAK_FILE'\n`,
  'src/leak/marked.ts': `import '@tanstack/react-start/client-only'
export const leak = () => 'MARK_LEAK_MARKED'
`,
  'src/leak/plain.ts': `export const leak = () => 'MARK_PLAIN'\n`,
}
const leakImports = {
  '#leak': {
    'react-server': './src/leak/leak.client.ts',
    default: './src/leak/plain.ts',
  },
  '#leakMarked': {
    'react-server': './src/leak/marked.ts',
    default: './src/leak/plain.ts',
  },
}

const appFiles = (specifiers: Array<string>) => ({
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
${specifiers.map((specifier, index) => `import { ${specifier.startsWith('#where') ? 'where' : 'leak'} as read${index} } from '${specifier}'`).join('\n')}
export const read = createServerFn().handler(() => [${specifiers.map((_, index) => `read${index}()`).join(', ')}].join(' '))
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { read } from '../fns'
export const Route = createFileRoute('/')({
  loader: () => read(),
  component: Page,
})
function Page() {
  return <p data-testid="label">read {Route.useLoaderData()}</p>
}
`,
})

const recorder = () => {
  const violations: Array<Violation> = []
  return {
    violations,
    start: {
      importProtection: {
        onViolation: (info: Violation) => {
          violations.push(info)
        },
      },
    },
  }
}

const summary = (violations: Array<Violation>) =>
  [
    ...new Set(
      violations.map(
        ({ env, type, specifier, resolved }) =>
          `${env} ${type} ${specifier} ${resolved?.split('/').slice(-2).join('/')}`,
      ),
    ),
  ].sort()

const leakViolations = (env: string) => [
  `${env} file #leak leak/leak.client.ts`,
  `${env} marker #leakMarked leak/marked.ts`,
]

const devFiles = {
  'package.json': packageJson({ ...whereImports, ...leakImports }),
  ...whereFiles,
  ...leakFiles,
  ...appFiles(['#where', '#whereMarked', '#leak', '#leakMarked']),
}

/** The provider's environment and the page of a dev server, per host. */
const devHosts = {
  'Rsbuild dev': async (start: Record<string, unknown>) => {
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: devFiles,
    })
    const page = await (await fetch(new URL('/', server.url))).text()
    return { env: 'rsc', page }
  },
  'Vite dev': async (start: Record<string, unknown>) => {
    const server = await startRscDevServer({
      listen: true,
      start,
      files: devFiles,
    })
    return { env: 'rsc', page: (await server.fetch('/')).body }
  },
}

describe.each(Object.keys(devHosts) as Array<keyof typeof devHosts>)(
  '%s with RSC',
  (host) => {
    test('the provider judges the files its react-server condition resolves', async () => {
      const { violations, start } = recorder()
      const { env, page } = await devHosts[host](start)
      expect(page).toContain('MARK_SERVER MARK_SERVER')
      expect(page).not.toMatch(/MARK_LEAK_|MARK_PLAIN|MARK_CLIENT_/)
      expect(summary(violations)).toEqual(leakViolations(env))
    })
  },
)

describe('Rsbuild build with RSC', () => {
  test('a file only the default condition names is not reported', async () => {
    const { violations, start } = recorder()
    const server = await startRscRsbuildPreviewServer({
      start,
      files: {
        'package.json': packageJson(whereImports),
        ...whereFiles,
        ...appFiles(['#where', '#whereMarked']),
      },
    })
    expect(server.errors).toEqual([])
    expect(summary(violations)).toEqual([])
    const page = await (await fetch(new URL('/', server.url))).text()
    expect(page).toContain('MARK_SERVER MARK_SERVER')
  })

  test('a denied file only the react-server condition names fails the build', async () => {
    const { violations, start } = recorder()
    const built = await startRscRsbuildPreviewServer({
      start,
      files: {
        'package.json': packageJson(leakImports),
        ...leakFiles,
        ...appFiles(['#leak', '#leakMarked']),
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(built).toBeInstanceOf(AggregateError)
    expect(summary(violations)).toEqual(leakViolations('rsc'))
  })
})
