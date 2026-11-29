/**
 * A Start app in production, served the way a host serves it (SPEC G11): built
 * with Start's Vite or Rsbuild plugin and default entries, its client output
 * served as static files and every other request handed to the server entry's
 * `fetch`, for a real page.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { serve } from 'srvx/node'
import { staticMiddleware } from 'srvx/static'
import ts from 'typescript'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { callByIdExports } from '../build-harness'
import { openTestPage } from '../test-page'
import { routerFile as routerFileOf } from '../request-probe'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { StartBuild } from '../build-harness'

/** Start's default React client entry and server entry. */
export const startEntryFiles = {
  'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
}

export const startPageEntries = {
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
import * as entry from '../src/client-entry'
;(globalThis as any).__app = entry
hydrateRoot(document, createElement(StartClient))
`,
  'harness/server-entry.ts': `import handler from '@tanstack/react-start/server-entry'
import * as entry from '../src/ssr-entry'
;(globalThis as any).__tssBuildHarnessEntry = entry
export default handler
`,
}

export const pageEntries = {
  'src/client-entry.ts': `export { getRouter } from './router'\n`,
  'src/ssr-entry.ts': `export { getRouter } from './router'
export { renderPath } from '../harness/render'
${callByIdExports}`,
}

export const routerFile = routerFileOf('@tanstack/react-router')

export function rootDocument(to: Array<string> = []) {
  const links = to
    .map(
      (target) =>
        `<Link to=${JSON.stringify(target)} data-testid=${JSON.stringify(`to-${target.replace(/\//g, '') || 'home'}`)}>${target}</Link>`,
    )
    .join('\n          ')
  return `import { HeadContent, Link, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: Root,
  notFoundComponent: () => <p>MARK_NOT_FOUND</p>,
})
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <nav>
          ${links}
        </nav>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`
}

export interface ServedStartBuild {
  url: string
  fetch: (url: string, init?: RequestInit) => Promise<Response>
  close: () => Promise<void>
}

/**
 * Node's own `import()`: a built server bundle loads its chunks itself, which
 * Vitest's runner would try to resolve.
 */
const nativeImport = createRequire(import.meta.url)(
  '../../../compiler-test-utils/src/native-import.cjs',
) as (specifier: string) => Promise<Record<string, unknown>>

async function serverFetch(build: StartBuild) {
  const entryFile = path.join(build.ssr.outDir, build.ssr.entry.fileName)
  const module = (await nativeImport(pathToFileURL(entryFile).href)) as {
    default?: { fetch?: unknown; default?: { fetch?: unknown } }
  }
  const handler = module.default?.fetch
    ? module.default
    : module.default?.default
  if (typeof handler?.fetch !== 'function') {
    throw new Error(`${entryFile} does not export a server entry`)
  }
  return handler.fetch as (request: Request) => Promise<Response>
}

export function serveStartBuild(build: StartBuild): Promise<ServedStartBuild> {
  return closeAtEnd(() => serveStartBuildShared(build))
}

export async function serveStartBuildShared(
  build: StartBuild,
): Promise<ServedStartBuild> {
  const handle = await serverFetch(build)
  const clientDir = path.resolve(build.client.outDir)
  const server = serve({
    hostname: '127.0.0.1',
    port: 0,
    silent: true,
    middleware: [staticMiddleware({ dir: clientDir })],
    fetch: handle,
  })
  const close = () => server.close(true)
  await server.ready().catch(async (error: unknown) => {
    await close()
    throw error
  })
  const url = server.url!
  return {
    url,
    fetch: (target, init) => fetch(new URL(target, url), init),
    close,
  }
}

export interface AppPage extends BrowserPage {
  serverFnRequests: Array<string>
  scriptRequests: Array<string>
  follow: (name: string) => Promise<void>
}

export async function openAppPage(
  served: Pick<ServedStartBuild, 'url'>,
  pathname: string,
): Promise<AppPage> {
  const serverFnRequests: Array<string> = []
  const scriptRequests: Array<string> = []
  const page = await openTestPage(new URL(pathname, served.url).href)
  page.page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/_serverFn/')) {
      serverFnRequests.push(url.pathname)
    } else if (request.resourceType() === 'script') {
      scriptRequests.push(url.pathname + url.search)
    }
  })
  await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  return {
    ...page,
    serverFnRequests,
    scriptRequests,
    follow: (name) => page.page.locator(`[data-testid=to-${name}]`).click(),
  }
}

export function typeCheck(
  root: string,
  files: Array<string>,
  options: ts.CompilerOptions = {},
) {
  const program = ts.createProgram(
    files.map((file) => path.join(root, file)),
    {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      jsx: ts.JsxEmit.Preserve,
      skipLibCheck: true,
      types: [],
      ...options,
    },
  )
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => {
    const where = diagnostic.file
      ? `${path.relative(root, diagnostic.file.fileName)}:${diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1}`
      : ''
    return `${where} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`
  })
}
