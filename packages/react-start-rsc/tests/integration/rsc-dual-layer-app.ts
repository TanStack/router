/**
 * An RSC app whose exempt `'use client'` `ClientBox` (importing a denied
 * `.client.ts` helper) is rendered by the route `/uc` and by a server
 * component: both spans show the helper's label.
 */
import { expect } from 'vitest'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'

export const dualLayerStart = {
  importProtection: {
    behavior: 'error',
    exclude: ['**/ClientBox.tsx'],
  },
}

export const dualLayerBase = {
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <main>index</main> })
`,
  'src/utils/browser.client.ts': `export function clientLabel(): string {
  return 'client-only label'
}
`,
  'src/utils/ClientBox.tsx': `'use client'
import { clientLabel } from './browser.client'
export function ClientBox() {
  return <span data-testid="client-box">{clientLabel()}</span>
}
`,
}

export const ucServer = (withClientBox: boolean) =>
  `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
${withClientBox ? `import { ClientBox } from './ClientBox'\n` : ''}function ServerPart() {
  return <section>${withClientBox ? '<ClientBox />' : '<em>just server</em>'}</section>
}
export const getUc = createServerFn({ method: 'GET' }).handler(async () =>
  renderServerComponent(<ServerPart />),
)
`

/** `ucServer(true)` whose server component also imports the denied helper. */
export const ucServerWithLabel = `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { clientLabel } from './browser.client'
import { ClientBox } from './ClientBox'
function ServerPart() {
  return (
    <section>
      <span data-testid="client-box">{clientLabel()}</span>
      <ClientBox />
    </section>
  )
}
export const getUc = createServerFn({ method: 'GET' }).handler(async () =>
  renderServerComponent(<ServerPart />),
)
`

export const ucRoute = {
  'src/utils/ucServer.tsx': ucServer(true),
  'src/routes/uc.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { ClientBox } from '../utils/ClientBox'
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
}

export function clientBoxLabels(html: string): Array<string> {
  return [
    ...html.matchAll(/<span data-testid="client-box">([^<]*)<\/span>/g),
  ].map((match) => match[1]!)
}

/** `/uc` answers 200 with `count` real labels and no error; a soft assertion at a `checkpoint`. */
export function expectRealLabels(
  page: { status: number; body: string },
  count: number,
  diagnostics: Array<ChannelDiagnostic>,
  checkpoint?: string,
) {
  ;(checkpoint === undefined ? expect : expect.soft)(
    {
      status: page.status,
      labels: clientBoxLabels(page.body),
      errors: diagnostics
        .filter(({ severity }) => severity === 'error')
        .map(({ text }) => text),
    },
    checkpoint,
  ).toEqual({
    status: 200,
    labels: Array.from({ length: count }, () => 'client-only label'),
    errors: [],
  })
}
