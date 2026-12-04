/**
 * Apps whose server component renders a `'use client'` component that
 * client-only code is restricted to (SPEC J6.1, J6.3): import protection
 * judges it where it runs (SSR, the client), not in the RSC environment,
 * where the bundler replaces it by client references.
 */
import { waitForHydration } from './rsc-app'
import type { Page } from '@tanstack/compiler-test-utils/test'

export interface Violation {
  env: string
  type: string
  importer: string
  specifier: string
}

export function recorder(behavior: 'mock' | 'error') {
  const violations: Array<Violation> = []
  return {
    violations,
    start: {
      importProtection: {
        behavior,
        onViolation: (info: Violation) => {
          violations.push(info)
        },
      },
    },
  }
}

export const summary = (violations: Array<Violation>) =>
  [
    ...new Set(
      violations.map(
        ({ env, type, importer, specifier }) =>
          `${env} ${type} ${importer.split('/').pop()} -> ${specifier}`,
      ),
    ),
  ].sort()

export function appWithComp(comp: {
  name?: string
  imports: string
  onClick?: string
}) {
  const name = comp.name ?? 'Comp'
  return {
    'src/c/page.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { Comp } from './${name}'
export const getC = createServerFn().handler(() =>
  renderServerComponent(<div data-testid="root">SERVER_ROOT <Comp /></div>),
)
`,
    [`src/c/${name}.tsx`]: `'use client'
${comp.imports}
import { useState } from 'react'
export function Comp() {
  const [value, setValue] = useState('')
  return <button data-testid="comp" onClick={() => setValue(${comp.onClick ?? `'MARK_OK'`})}>comp {value}</button>
}
`,
    'src/routes/c.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getC } from '../c/page'
export const Route = createFileRoute('/c')({
  loader: async () => ({ tree: await getC() }),
  component: Page,
})
function Page() {
  return <main data-testid="main">{Route.useLoaderData().tree}</main>
}
`,
  }
}

export const markedApp = appWithComp({
  imports: `import '@tanstack/react-start/client-only'`,
})

/** A package's `'use client'` widget using its server-only-marked `secret.js`. */
export const packageWidgetApp = {
  'node_modules/audit-lib/package.json': JSON.stringify({
    name: 'audit-lib',
    version: '1.0.0',
    type: 'module',
    peerDependencies: { '@tanstack/react-start': '*' },
    exports: { './widget': './widget.jsx' },
  }),
  'node_modules/audit-lib/secret.js': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_SECRET'
`,
  'node_modules/audit-lib/widget.jsx': `'use client'
import { secret } from './secret.js'
export function Widget() {
  return <b data-testid="widget">{secret()}</b>
}
`,
  'src/c/page.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { Widget } from 'audit-lib/widget'
export const getC = createServerFn().handler(() =>
  renderServerComponent(<div data-testid="root">SERVER_ROOT <Widget /></div>),
)
`,
  'src/routes/c.tsx': appWithComp({ imports: '' })['src/routes/c.tsx'],
}

/** `packageWidgetApp`, the route also reading the marked module through `title.js`. */
export const packageWidgetMixedApp = {
  ...packageWidgetApp,
  'node_modules/audit-lib/package.json': JSON.stringify({
    name: 'audit-lib',
    version: '1.0.0',
    type: 'module',
    peerDependencies: { '@tanstack/react-start': '*' },
    exports: { './widget': './widget.jsx', './title': './title.js' },
  }),
  'node_modules/audit-lib/title.js': `export { secret as title } from './secret.js'\n`,
  'src/routes/c.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { title } from 'audit-lib/title'
import { getC } from '../c/page'
export const Route = createFileRoute('/c')({
  loader: async () => ({ tree: await getC() }),
  component: Page,
})
function Page() {
  return <main data-testid="main">{String(title())}{Route.useLoaderData().tree}</main>
}
`,
}

export const clientFileApp = appWithComp({ name: 'Comp.client', imports: '' })

/** `Comp` imports React's `client-only` package. */
export const npmClientOnlyApp = {
  'node_modules/client-only/package.json': JSON.stringify({
    name: 'client-only',
    version: '0.0.1',
    exports: {
      '.': { 'react-server': './error.js', default: './index.js' },
    },
  }),
  'node_modules/client-only/index.js': '',
  'node_modules/client-only/error.js': `throw new Error('This module cannot be imported from a Server Component module. It should only be used from a Client Component.')\n`,
  ...appWithComp({ imports: `import 'client-only'` }),
}

export const clientHelperApp = {
  'src/c/store.client.ts': `export const read = () => 'MARK_OK'\n`,
  ...appWithComp({
    imports: `import { read } from './store.client'`,
    onClick: 'read()',
  }),
}

export async function expectCompClicks(page: Page): Promise<void> {
  await waitForHydration(page)
  await page
    .locator('[data-testid=root]', { hasText: /SERVER_ROOT comp/ })
    .waitFor({ timeout: 5_000 })
  await page.locator('[data-testid=comp]').click()
  await page
    .locator('[data-testid=comp]', { hasText: /comp MARK_OK/ })
    .waitFor()
}

/** `ClientBox.client.tsx` rendered by `getUc`'s server component (and by `/uc` with `route`). */
export function clientBoxApp(route: boolean): Record<string, string> {
  return {
    'src/utils/ClientBox.client.tsx': `'use client'
export function ClientBox() {
  return <span data-testid="client-box">{'client-only label'}</span>
}
`,
    'src/utils/ucServer.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ClientBox } from './ClientBox.client'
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
${route ? `import { ClientBox } from '../utils/ClientBox.client'\n` : ''}import { getUc } from '../utils/ucServer'
export const Route = createFileRoute('/uc')({
  loader: async () => ({ Server: await getUc() }),
  component: Uc,
})
function Uc() {
  const { Server } = Route.useLoaderData()
  return (
    <main>
      ${route ? '<ClientBox />' : ''}
      {Server}
    </main>
  )
}
`,
  }
}
