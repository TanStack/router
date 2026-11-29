/**
 * The fixes an import-protection report suggests for a `'use client'`
 * `*.client.*` component a server component renders, applied as the printed
 * report gives them, build with `behavior: 'error'` and work in a browser:
 * the rename, and `<ClientOnly>` in another `'use client'` component.
 */
import { expect } from 'vitest'
import { waitForHydration } from './rsc-app'
import { recorder } from './rsc-use-client-app'
import type { Page } from '@tanstack/compiler-test-utils/test'

const comp = `'use client'
import { useState } from 'react'
export function Comp() {
  const [value, setValue] = useState('')
  return <button data-testid="comp" onClick={() => setValue('MARK_OK')}>comp {value}</button>
}
`

const serverFn = (name: string, render: string, imports: string) =>
  `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
${imports}
export const ${name} = createServerFn().handler(() =>
  renderServerComponent(<div data-testid="root">${render}</div>),
)
`

const route = (
  path: string,
  fn: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { ${fn} } from '../${path}/page'
export const Route = createFileRoute('/${path}')({
  loader: async () => ({ tree: await ${fn}() }),
  component: Page,
})
function Page() {
  return <main data-testid="main">{Route.useLoaderData().tree}</main>
}
`

const deniedApp: Record<string, string> = {
  'src/c/Comp.client.tsx': comp,
  'src/c/page.tsx': serverFn(
    'getC',
    'SERVER_ROOT <Comp />',
    `import { Comp } from './Comp.client'`,
  ),
  'src/routes/c.tsx': route('c', 'getC'),
  'src/n/Comp.client.tsx': comp,
  'src/n/ServerChart.tsx': `import { Comp } from './Comp.client'
export function ServerChart() {
  return <section>NESTED <Comp /></section>
}
`,
  'src/n/page.tsx': serverFn(
    'getN',
    'SERVER_ROOT <ServerChart />',
    `import { ServerChart } from './ServerChart'`,
  ),
  'src/routes/n.tsx': route('n', 'getN'),
}

const renderedBy: Record<string, string> = {
  'src/c/Comp.client.tsx': 'src/c/page.tsx',
  'src/n/Comp.client.tsx': 'src/n/ServerChart.tsx',
}

function reportOf(error: unknown): string {
  return error instanceof AggregateError
    ? error.errors
        .map((e: unknown) => (typeof e === 'string' ? e : String(e)))
        .join('\n')
    : String(error instanceof Error ? error.message : error)
}

function printedFixes(report: string) {
  const renames = [
    ...report.matchAll(
      /if it can render there, rename (\S+) to (\S+) \(and the imports of it\)/g,
    ),
  ].map((m) => [m[1]!, m[2]!] as const)
  const clientOnly = [
    ...report.matchAll(
      /render it inside <ClientOnly fallback=\{\.\.\.\}> \(ClientOnly from (\S+)\) in another 'use client' component/g,
    ),
  ].map((m) => m[1]!)
  return { renames, clientOnly }
}

function renamedApp(
  renames: ReadonlyArray<readonly [string, string]>,
): Record<string, string> {
  const files = { ...deniedApp }
  for (const [from, to] of renames) {
    const content = files[from]!
    delete files[from]
    files[to] = content
    const importer = renderedBy[from]!
    const name = (file: string) =>
      `./${file
        .split('/')
        .pop()!
        .replace(/\.tsx$/, '')}`
    files[importer] = files[importer]!.replace(
      `'${name(from)}'`,
      `'${name(to)}'`,
    )
  }
  return files
}

function clientOnlyApp(pkg: string): Record<string, string> {
  const files = { ...deniedApp }
  for (const [denied, importer] of Object.entries(renderedBy)) {
    const dir = denied.slice(0, denied.lastIndexOf('/'))
    files[`${dir}/CompClientOnly.tsx`] = `'use client'
import { ClientOnly } from '${pkg}'
import { Comp } from './Comp.client'
export function CompClientOnly() {
  return <ClientOnly fallback={<i data-testid="fallback">Waiting</i>}><Comp /></ClientOnly>
}
`
    files[importer] = files[importer]!.replace(
      `import { Comp } from './Comp.client'`,
      `import { CompClientOnly as Comp } from './CompClientOnly'`,
    )
  }
  return files
}

async function expectRoutesWork(
  url: string,
  open: (pathname: string) => Promise<Page>,
  ssr: 'component' | 'fallback',
): Promise<void> {
  for (const pathname of ['/c', '/n']) {
    const html = await (await fetch(new URL(pathname, url))).text()
    expect(html, pathname).toContain('SERVER_ROOT')
    if (ssr === 'component') {
      expect(html, pathname).toContain('data-testid="comp"')
    } else {
      expect(html, pathname).toContain('data-testid="fallback"')
      expect(html, pathname).not.toContain('data-testid="comp"')
    }
    const page = await open(pathname)
    await waitForHydration(page)
    await page.locator('[data-testid=comp]').click()
    await page
      .locator('[data-testid=comp]', { hasText: /comp MARK_OK/ })
      .waitFor()
  }
}

const deniedFiles = Object.keys(renderedBy).sort()

export async function expectPrintedFixesWork<TServer extends { url: string }>(
  build: (options: {
    start: Record<string, unknown>
    files: Record<string, string>
  }) => Promise<TServer>,
  open: (server: TServer, pathname: string) => Promise<Page>,
) {
  const builtWith = (files: Record<string, string>) =>
    build({ start: recorder('error').start, files })
  const report = reportOf(
    await builtWith(deniedApp).then(
      () => 'built',
      (error: unknown) => error,
    ),
  )
  // (no trace of framework and virtual modules: no NUL byte)
  expect(report).not.toContain('\0')
  const { renames, clientOnly } = printedFixes(report)
  expect(renames.map(([from]) => from).sort()).toEqual(deniedFiles)
  expect(clientOnly).toEqual(deniedFiles.map(() => '@tanstack/react-router'))

  const renamed = await builtWith(renamedApp(renames))
  await expectRoutesWork(
    renamed.url,
    (pathname) => open(renamed, pathname),
    'component',
  )
  const wrapped = await builtWith(clientOnlyApp(clientOnly[0]!))
  await expectRoutesWork(
    wrapped.url,
    (pathname) => open(wrapped, pathname),
    'fallback',
  )
}
