/**
 * Rsbuild RSC build whose `'use client'` `ClientBox` is rendered by a route
 * and by a server component (one module per server layer): an exempt
 * component's import is real in both layers (SPEC J6.7), and a component that
 * is itself a denied file is reported whichever layer compiles it (SPEC J6.1).
 */
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { rejection, violationsOf } from '../../importProtection/start-apps'
import { rsbuildRscLinks } from '../../start-plugins'
import { documentRoot, routerModule } from './hosts'

/** `ClientBox` (in `file`, importing `./browser.client` with `helper`) rendered by `/uc` and by `getUc`'s server component. */
function rscApp(file: string, helper: boolean): Record<string, string> {
  const box = file.replace(/\.tsx$/, '')
  return {
    'src/router.tsx': routerModule,
    'src/routes/__root.tsx': documentRoot,
    'src/utils/browser.client.ts': `export function clientLabel(): string {
  return 'client-only label'
}
`,
    [`src/utils/${file}`]: `'use client'
${helper ? `import { clientLabel } from './browser.client'\n` : ''}export function ClientBox() {
  return <span data-testid="client-box">{${helper ? 'clientLabel()' : `'client-only label'`}}</span>
}
`,
    'src/utils/ucServer.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ClientBox } from './${box}'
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
import { ClientBox } from '../utils/${box}'
import { getUc } from '../utils/ucServer'
export const Route = createFileRoute('/uc')({
  loader: async () => ({ Server: await getUc() }),
  component: Uc,
})
function Uc() {
  const { Server } = Route.useLoaderData()
  return (
    <main>
      <ClientBox />
      {Server}
    </main>
  )
}
`,
    'src/entry.ts': `export {}\n`,
    'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
  }
}

const build = (
  files: Record<string, string>,
  importProtection: Record<string, unknown>,
) =>
  buildStart({
    bundler: 'rsbuild',
    files,
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { rsc: { enabled: true }, importProtection } as never,
  })

describe('Rsbuild RSC build, a client component in both layers', () => {
  test("an exempt component's denied import is real in both layers", async () => {
    const built = await build(rscApp('ClientBox.tsx', true), {
      behavior: 'error',
      exclude: ['**/ClientBox.tsx'],
    })
    expect(violationsOf(built)).toEqual([])
    const { url } = await built.preview()
    const html = await (await fetch(new URL('/uc', url))).text()
    expect(
      [...html.matchAll(/data-testid="client-box">([^<]*)</g)].map((m) => m[1]),
    ).toEqual(['client-only label', 'client-only label'])
  })

  test("a client component that is itself a denied file fails the build with behavior 'error'", async () => {
    const failed = await rejection(
      build(rscApp('ClientBox.client.tsx', false), { behavior: 'error' }),
    )
    expect(
      violationsOf(failed).map(({ environment, importer, specifier }) => ({
        environment,
        denied: specifier.endsWith('ClientBox.client'),
        importer: importer.replace(/:.*/, ''),
      })),
    ).toContainEqual({
      environment: 'server',
      denied: true,
      importer: 'src/routes/uc.tsx',
    })
  })

  // SSR gets the denied component through the server component's client reference too, which the
  // compiler does not read: the file's own module, its mock (SPEC J6.1, J6.6).
  test("an exempt route and a server component's client reference both render a denied client component: the build fails at the component", async () => {
    const failed = await rejection(
      build(rscApp('ClientBox.client.tsx', false), {
        behavior: 'error',
        exclude: ['**/uc.tsx'],
      }),
    )
    expect(failed).toBeInstanceOf(StartBuildError)
    expectDiagnostic(failed.diagnostics, {
      severity: 'error',
      file: 'src/utils/ClientBox.client.tsx',
    })
  })
})
