/**
 * An app whose cases import two bindings of a denied module and read one only
 * where the client erases it (server fn handler, route `server`, `<Hydrate>`
 * children); each exports `leak`, the binding the client keeps.
 */

export const realMark = 'REAL_DENIED'

export const clientMark = 'REAL_CLIENT_ONLY'

const denied = (name: string) => `;(globalThis as any).realLoaded = '${name}'
export const a = () => '${realMark} ${name} a'
export const b = () => '${realMark} ${name} b'
export default () => '${realMark} ${name} default'
`

const deniedFiles = {
  'node_modules/server-sdk/package.json': JSON.stringify({
    name: 'server-sdk',
    type: 'module',
    exports: './index.js',
  }),
  'node_modules/server-sdk/index.js': denied('server-sdk').replace(
    ' as any',
    '',
  ),
  'src/secret.server.ts': denied('secret.server'),
  'src/widget.client.ts': `export const a = () => '${clientMark} a'
export const b = () => '${clientMark} b'
`,
}

const serverFn = `import { createServerFn } from '@tanstack/react-start'\n`

export const moduleCases: Record<string, string> = {
  'start-server.ts': `${serverFn}import { getCookie, setCookie } from '@tanstack/react-start/server'
export const fn = createServerFn().handler(() => getCookie('a'))
export const leak = () => setCookie
`,
  'named.ts': `${serverFn}import { a, b } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const leak = () => b
`,
  'default-pruned.ts': `${serverFn}import a, { b } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const leak = () => b
`,
  'default-kept.ts': `${serverFn}import b, { a } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const leak = () => b
`,
  'namespace.ts': `${serverFn}import a, * as sdk from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const leak = () => sdk.b
`,
  'reexport.ts': `${serverFn}import { a } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export { b as leak } from 'server-sdk'
`,
  'server-file.ts': `${serverFn}import { a, b } from '../secret.server'
export const fn = createServerFn().handler(() => a())
export const leak = () => b
`,
  'sibling.ts': `${serverFn}import { a, b } from 'server-sdk'
import { b as b2 } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const leak = () => (b === b2 ? b : 'two modules')
`,
  'hydrate.tsx': `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
import { a, b } from 'server-sdk'
export function Page() {
  return <Hydrate when={load()}><p>{String(a)}</p></Hydrate>
}
export const leak = () => b
`,
}

/** Cases with no client report: a kept type-only specifier, and a client-only file the server denies. */
export const unreportedCases: Record<string, string> = {
  'type-kept.ts': `${serverFn}import { a, b } from 'server-sdk'
export const fn = createServerFn().handler(() => a())
export const use = (x: typeof b): string => typeof x
`,
  'client-only.ts': `import { createClientOnlyFn } from '@tanstack/react-start'
import { a, b } from '../widget.client'
export const fn = createClientOnlyFn(() => a())
export const use = () => b()
`,
}

export const expectedServerImporters = ['src/cases/client-only.ts']

export const routeCases: Record<string, string> = {
  'route-module.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { a, b } from 'server-sdk'
export const Route = createFileRoute('/route-module')({
  server: { handlers: { GET: () => new Response(a()) } },
  head: () => ({ meta: [{ title: String(b) }] }),
  component: () => <p>route module</p>,
})
`,
  'split-chunk.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { a, b } from 'server-sdk'
export const Route = createFileRoute('/split-chunk')({
  server: { handlers: { GET: () => new Response(a()) } },
  component: () => <p>{String(b)}</p>,
})
`,
}

export const expectedImporters = [
  ...Object.keys(moduleCases).map((file) => `src/cases/${file}`),
  ...Object.keys(routeCases).map((file) => `src/routes/${file}`),
].sort()

const entry = `${Object.keys(moduleCases)
  .map(
    (file, index) =>
      `import { leak as c${index} } from './cases/${file.replace(/\.tsx?$/, '')}'`,
  )
  .join('\n')}
${Object.keys(unreportedCases)
  .map(
    (file, index) =>
      `import { use as u${index} } from './cases/${file.replace(/\.tsx?$/, '')}'`,
  )
  .join('\n')}
import { routeTree } from './routeTree.gen'
export const leaks = { ${Object.keys(moduleCases)
  .map((file, index) => `${JSON.stringify(file)}: c${index}`)
  .join(', ')} }
;(globalThis as any).partialLeaks = leaks
;(globalThis as any).partialRouteTree = routeTree
;(globalThis as any).partialUses = [${Object.keys(unreportedCases)
  .map((_, index) => `u${index}`)
  .join(', ')}]
export { getRouter } from './router'
`

export const partialPruneApp: Record<string, string> = {
  ...deniedFiles,
  ...Object.fromEntries(
    Object.entries({ ...moduleCases, ...unreportedCases }).map(
      ([file, code]) => [`src/cases/${file}`, code],
    ),
  ),
  ...Object.fromEntries(
    Object.entries(routeCases).map(([file, code]) => [
      `src/routes/${file}`,
      code,
    ]),
  ),
  'src/entry.ts': entry,
  'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
}

// The server's case alone: a failing client build stops Vite before its server environment.
export const serverCaseApp: Record<string, string> = {
  ...deniedFiles,
  'src/cases/client-only.ts': unreportedCases['client-only.ts']!,
  'src/entry.ts': `export { use } from './cases/client-only'\n`,
}

export const partialPruneProtection = {
  client: { specifiers: ['server-sdk'] },
  mockAccess: 'off' as const,
}

export const readLeaks = `const leaks = globalThis.partialLeaks
return {
  leaks: Object.fromEntries(Object.entries(leaks).map(([name, leak]) => [name, describeValue(leak(), '${realMark}')])),
  realLoaded: globalThis.realLoaded ?? null,
}`

export const loadSplitChunk = `const splitRoute = Object.values(globalThis.partialRouteTree.children).find((route) => route.options.path === '/split-chunk')
await splitRoute.options.component.preload()
`

export const mockedLeaks = {
  leaks: Object.fromEntries(
    Object.keys(moduleCases).map((file) => [file, 'a safe mock']),
  ),
  realLoaded: null,
}
