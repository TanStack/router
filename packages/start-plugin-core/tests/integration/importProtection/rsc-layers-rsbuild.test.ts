/**
 * Rsbuild RSC build, whose server environment compiles a `'use client'`
 * component in two layers (SSR renders it, RSC holds a client reference): its
 * denied import is reported once, whichever layer compiles it first.
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { buildStart } from '../../build-start'
import {
  expectPrinted,
  rejection,
  violationsOf,
} from '../../importProtection/start-apps'
import { rsbuildRscLinks } from '../../start-plugins'
import { documentRoot, routerModule } from './hosts'
import type {
  StartBuild,
  StartBuildError,
  StartBuildOptions,
} from '../../build-harness'

/** `ClientBox` imports a `.client` file and a server component renders it; with `routeImports` `/uc` renders it too (SSR layer first). */
function rscApp(routeImports: boolean): Record<string, string> {
  return {
    'src/router.tsx': routerModule,
    'src/routes/__root.tsx': documentRoot,
    'src/utils/browser.client.ts': `export function clientLabel(): string {
  return 'client-only label'
}
`,
    'src/utils/ClientBox.tsx': `'use client'
import { clientLabel } from './browser.client'
export function ClientBox() {
  return <span>{clientLabel()}</span>
}
`,
    'src/utils/ucServer.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ClientBox } from './ClientBox'
function ServerPart() {
  return (
    <section>
      <ClientBox />
    </section>
  )
}
export const getUc = createServerFn({ method: 'GET' }).handler(async () =>
  renderServerComponent(<ServerPart />),
)
`,
    'src/routes/uc.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getUc } from '~/utils/ucServer'
${routeImports ? `import { ClientBox } from '~/utils/ClientBox'\n` : ''}export const Route = createFileRoute('/uc')({
  loader: async () => ({ Server: await getUc() }),
  component: Uc,
})
function Uc() {
  const { Server } = Route.useLoaderData()
  return (
    <main>
      ${routeImports ? '<ClientBox />' : ''}
      {Server}
    </main>
  )
}
`,
    'src/entry.ts': `export {}\n`,
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        jsx: 'react-jsx',
        paths: { '~/*': ['./src/*'] },
      },
    }),
  }
}

// A spread: `rsc` is a React Start option, not in the shared config type.
const rscEnabled = { rsc: { enabled: true } }

function buildRscApp(
  routeImports: boolean,
  behavior: 'error' | 'mock',
  options: Partial<StartBuildOptions> = {},
) {
  return buildStart({
    bundler: 'rsbuild',
    files: rscApp(routeImports),
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { ...rscEnabled, importProtection: { behavior } },
    ...options,
  })
}

/** One violation (`ClientBox.tsx` → `./browser.client`), told and printed with `severity`, and nothing else. */
function expectClientBoxReport(
  recorded: StartBuild | StartBuildError,
  severity: 'error' | 'warning',
) {
  const reports = violationsOf(recorded)
  expect(reports).toEqual([
    expect.objectContaining({
      environment: 'server',
      importer: expect.stringMatching(/^src\/utils\/ClientBox\.tsx(:|$)/),
      specifier: './browser.client',
    }),
  ])
  expectPrinted(recorded.diagnostics, recorded.root, reports[0]!, severity)
  if (severity === 'warning') {
    expect(problems(recorded.diagnostics)).toHaveLength(1)
  }
}

describe.each([
  { order: 'SSR layer first', routeImports: true },
  { order: 'RSC layer first', routeImports: false },
])('Rsbuild RSC build, $order', ({ routeImports }) => {
  test("behavior 'error' fails the build on the client component's .client import", async () => {
    expectClientBoxReport(
      await rejection(buildRscApp(routeImports, 'error')),
      'error',
    )
  })

  test("behavior 'mock' warns once and tells onViolation once", async () => {
    expectClientBoxReport(await buildRscApp(routeImports, 'mock'), 'warning')
  })
})

describe('Rsbuild RSC build restored from the persistent cache, SSR layer first', () => {
  test("behavior 'mock' warns once and tells onViolation once", async () => {
    const warm = await buildRscApp(true, 'mock', {
      builds: 2,
      rsbuildConfig: { performance: { buildCache: true } },
    })
    expectClientBoxReport(warm, 'warning')
  })
})
