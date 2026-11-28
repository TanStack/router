// Code-splitter bugs main had in client output, fixed, in real builds
// (oracle/KNOWN-BUGS.md).
import { BuildError } from '@tanstack/compiler-test-utils/build-harness'
import { describe, expect, test } from 'vitest'
import {
  findDiagnostics,
  mentionsFile,
} from '@tanstack/compiler-test-utils/diagnostics'
import { build, clientMountEntry, head, routeApp } from '../build-harness'
import type { Bundler } from '@tanstack/compiler-test-utils/build-harness'

const clientBundlers: Array<Bundler> = ['vite', 'rspack', 'webpack']

describe('server-only route options on the client', () => {
  // Start's client `deleteNodes`
  const deleteNodes = ['ssr', 'server', 'headers']

  async function secretPlacement(bundler: Bundler, option: string, cast = '') {
    const app = await build({
      bundler,
      env: 'client',
      pluginOptions: { codeSplittingOptions: { deleteNodes } },
      files: routeApp(
        `${head}import { readSecret } from '../db.server'
export const Route = createFileRoute('/')({
  ${option},
  component: () => <p>page</p>,
}${cast})
`,
        {
          env: 'client',
          files: {
            'db.server.ts': `export function readSecret() {
  return (globalThis as any).MARK_SERVER_SECRET
}
`,
          },
        },
      ),
    })
    return app.where('MARK_SERVER_SECRET')
  }

  // The router transform decides what stays, so one bundler shows it.
  // main: an `ssr()` method's server code reaches the client bundle
  test.each([
    ['an `ssr` property', 'ssr: () => !!readSecret()'],
    ['an `ssr()` method', 'ssr() { return !!readSecret() }'],
  ])('a client build has no server code of %s (vite)', async (_, option) => {
    expect(await secretPlacement('vite', option)).toBe('nowhere')
  })

  // main: options wrapped in a cast or `satisfies` are not read
  test.each(['as never', 'as any', 'satisfies object'])(
    'a client build has no server code of options wrapped in `%s` (vite)',
    async (cast) => {
      expect(
        await secretPlacement(
          'vite',
          'server: { handlers: { GET: () => readSecret() } }',
          ` ${cast}`,
        ),
      ).toBe('nowhere')
    },
  )
})

describe('symlinked route files', () => {
  async function serverCodePlacement(bundler: Bundler, linked: boolean) {
    const route = `${head}import { readSecret } from '../db.server'
export const Route = createFileRoute('/')({
  server: { handlers: { GET: () => readSecret() } },
  component: () => <p>page</p>,
})
`
    const files = routeApp(route, {
      env: 'client',
      files: {
        'db.server.ts': `export function readSecret() {
  return (globalThis as any).MARK_SERVER_SECRET
}
`,
      },
    })
    if (linked) {
      delete files['routes/index.tsx']
      files['linked/index.tsx'] = route
    }
    try {
      const app = await build({
        bundler,
        env: 'client',
        pluginOptions: { codeSplittingOptions: { deleteNodes: ['server'] } },
        files,
        symlinks: linked ? { 'routes/index.tsx': 'linked/index.tsx' } : {},
      })
      return app.where('MARK_SERVER_SECRET')
    } catch (error) {
      if (
        error instanceof BuildError &&
        error.errors.some(
          (text) =>
            mentionsFile(text, 'routes/index.tsx') ||
            mentionsFile(text, 'linked/index.tsx'),
        )
      ) {
        return 'refused'
      }
      throw error
    }
  }

  // main: a symlinked route file is never compiled, silently (#8514)
  test.each(clientBundlers)(
    'a client build of a symlinked route file has no server handler code (%s)',
    async (bundler) => {
      expect(['nowhere', 'refused']).toContain(
        await serverCodePlacement(bundler, true),
      )
    },
  )
})

describe('production builds', () => {
  // An exported component the entry imports eagerly may stay unsplit with a
  // build warning (J2.8); `nodeEnv: null` unsets NODE_ENV.
  async function productionWarnings(bundler: Bundler, nodeEnv?: null) {
    const app = await build({
      bundler,
      env: 'client',
      nodeEnv,
      files: routeApp(
        `${head}export function Page() {
  return <p>MARK_PAGE</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: () => <p>error</p>,
})
`,
        {
          env: 'client',
          files: {
            'entry.ts': `${clientMountEntry}export { Page } from './routes/index'\n`,
          },
        },
      ),
    })
    const run = await app.run(
      'await entry.mount(entry.Route.options.component)',
    )
    expect(run.html).toContain('MARK_PAGE')
    const namingRoute = { file: 'routes/index.tsx', root: app.root }
    return {
      split: app.where('MARK_PAGE') === 'lazy',
      warned:
        findDiagnostics([...app.warnings, ...app.consoleMessages], {
          ...namingRoute,
          severity: 'warning',
        }).length > 0,
      loggedInPage: run.logs.length > 0,
    }
  }

  test.each(['rspack', 'webpack'] as const)(
    'a production client bundle logs no development warning in the page; the build warns when the exported component stays eager (%s)',
    async (bundler) => {
      const { split, warned, loggedInPage } = await productionWarnings(bundler)
      expect(split || warned).toBe(true)
      expect(loggedInPage).toBe(false)
    },
  )

  // main: the dev warning ships unless the process's NODE_ENV is production
  test.each(['rspack', 'webpack'] as const)(
    'a production client bundle logs no development warning in the page when NODE_ENV is unset (%s)',
    async (bundler) => {
      expect((await productionWarnings(bundler, null)).loggedInPage).toBe(false)
    },
  )
})
