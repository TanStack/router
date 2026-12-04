/**
 * An RSC app whose shared files (`Box.tsx`, `shared.tsx`, `label.ts`) both
 * the route (SSR) and a server component (`rsc`) import, so each is a module
 * of both environments.
 */
import { expect } from 'vitest'

export interface ImportInfo {
  env: string
  envType: string
  type: string
  importer: string
  specifier: string
}

/** Each call as `env envType type importer -> specifier`, in call order. */
export const calls = (infos: Array<ImportInfo>) =>
  infos.map(
    ({ env, envType, type, importer, specifier }) =>
      `${env} ${envType} ${type} ${importer.split('/').pop()} -> ${specifier}`,
  )

export const summary = (infos: Array<ImportInfo>) =>
  [...new Set(calls(infos))].sort()

export function recorder(
  behavior: 'mock' | 'error',
  allow?: (info: ImportInfo) => boolean,
) {
  const violations: Array<ImportInfo> = []
  const asked: Array<ImportInfo> = []
  return {
    violations,
    asked,
    start: {
      importProtection: {
        behavior,
        onViolation: (info: ImportInfo) => {
          violations.push(info)
        },
        ...(allow && {
          allowImport: (info: ImportInfo) => {
            asked.push(info)
            return allow(info)
          },
        }),
      },
    },
  }
}

export const box = (marked: boolean) => `'use client'
${marked ? `import '@tanstack/react-start/client-only'\n` : ''}export function Box() {
  return <span data-testid="box">box</span>
}
`

export const labelModule = (withSecret: boolean) =>
  `${withSecret ? `import { secretLabel } from './secret.client'\n` : ''}import { where } from '#where'
export const label = () => ${withSecret ? `secretLabel() + ' ' + ` : ''}where()
`

export const environmentsFiles = {
  'package.json': JSON.stringify({
    name: 'app',
    private: true,
    type: 'module',
    imports: {
      '#where': {
        'react-server': './src/where/server.ts',
        default: './src/where/plain.ts',
      },
    },
  }),
  'src/where/server.ts': `export const where = () => 'MARK_WHERE_SERVER'\n`,
  'src/where/plain.ts': `export const where = () => 'MARK_WHERE_PLAIN'\n`,
  'src/lib/secret.client.ts': `export const secretLabel = () => 'MARK_SECRET'\n`,
  'src/lib/label.ts': labelModule(true),
  'src/lib/Box.tsx': box(false),
  'src/lib/shared.tsx': `import { Box } from './Box'
import { label } from './label'
export function Shared({ from }: { from: string }) {
  return (
    <div data-testid={'shared-' + from}>
      <b data-testid={'label-' + from}>{String(label())}</b>
      <Box />
    </div>
  )
}
`,
  'src/lib/server.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { Shared } from './shared'
export const getServer = createServerFn({ method: 'GET' }).handler(async () =>
  renderServerComponent(
    <section>
      <Shared from="server" />
    </section>,
  ),
)
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Shared } from '../lib/shared'
import { getServer } from '../lib/server'
export const Route = createFileRoute('/')({
  loader: async () => ({ Server: await getServer() }),
  component: Page,
})
function Page() {
  const { Server } = Route.useLoaderData()
  return (
    <main>
      <Shared from="route" />
      {Server}
    </main>
  )
}
`,
}

export function rendered(html: string) {
  const label = (from: string) =>
    new RegExp(`data-testid="label-${from}">([^<]*)<`).exec(html)?.[1] ?? null
  return {
    route: label('route'),
    server: label('server'),
    boxes: [...html.matchAll(/data-testid="box">box</g)].length,
  }
}

/** `/` answers 200 and shows `expected`; at a `checkpoint`, a soft assertion. */
export async function expectPage(
  url: string,
  expected: ReturnType<typeof rendered>,
  checkpoint?: string,
) {
  const response = await fetch(new URL('/', url))
  const html = await response.text()
  ;(checkpoint === undefined ? expect : expect.soft)(
    { status: response.status, ...rendered(html) },
    checkpoint,
  ).toEqual({
    status: 200,
    ...expected,
  })
  return html
}
