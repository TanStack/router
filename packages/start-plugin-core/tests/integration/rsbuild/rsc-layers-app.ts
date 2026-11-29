/**
 * An Rsbuild RSC app whose server fn (`fns.ts`) and `'use client'` component
 * (`ClientBox.tsx`) are each a module of both server layers: the route
 * (SSR) and a server component (RSC) use them.
 */
import { expect } from 'vitest'
import { documentRootFile, routerFile } from '../../request-probe'

export const sharedFns = (marker: string) =>
  `import { createServerFn } from '@tanstack/react-start'
export const shared = createServerFn().handler(() => '${marker}')
`

export const clientBox = (label: string) => `'use client'
export function ClientBox({ from }: { from: string }) {
  return <span data-testid={'box-' + from}>{'${label} ' + from}</span>
}
`

export const layersFiles = {
  'src/router.tsx': routerFile('@tanstack/react-router'),
  'src/routes/__root.tsx': documentRootFile,
  'src/shared/fns.ts': sharedFns('MARK_SHARED'),
  'src/shared/ClientBox.tsx': clientBox('box'),
  'src/shared/server.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ClientBox } from './ClientBox'
import { shared } from './fns'
async function ServerPart() {
  const value = await shared()
  return (
    <section>
      <p data-testid="server">{'server ' + value}</p>
      <ClientBox from="server" />
    </section>
  )
}
export const getServer = createServerFn().handler(async () => renderServerComponent(<ServerPart />))
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { ClientBox } from '../shared/ClientBox'
import { shared } from '../shared/fns'
import { getServer } from '../shared/server'
export const Route = createFileRoute('/')({
  loader: async () => ({ value: await shared(), Server: await getServer() }),
  component: Page,
})
function Page() {
  const { value, Server } = Route.useLoaderData()
  return (
    <main>
      <p data-testid="route">{'route ' + value}</p>
      <ClientBox from="route" />
      {Server}
    </main>
  )
}
`,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
}

function texts(html: string): Record<string, string> {
  return Object.fromEntries(
    [...html.matchAll(/data-testid="([^"]+)"[^>]*>([^<]*)</g)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  )
}

export async function expectBothLayers(
  url: string,
  marker: string,
  label: string,
) {
  const response = await fetch(new URL('/', url))
  expect({
    status: response.status,
    texts: texts(await response.text()),
  }).toEqual({
    status: 200,
    texts: {
      route: `route ${marker}`,
      'box-route': `${label} route`,
      server: `server ${marker}`,
      'box-server': `${label} server`,
    },
  })
}
