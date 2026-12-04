/** A Vite dev server of a temporary Start app with `tanstackStart()` (React: `@vitejs/plugin-react`). */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginNames } from '@tanstack/compiler-test-utils/build-harness'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import react from '@vitejs/plugin-react'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { startRuntimeLinks } from './build-harness'
import { inProbeRequest, requestFiles, rootRouteFile } from './request-probe'
import { startPlugins } from './start-plugins'
import type { StartFramework } from './start-plugins'
import type { TanStackStartViteInputConfig } from '../src/vite'
import type { PluginOption } from 'vite'
import type {
  DevServer,
  DevServerOptions,
} from '@tanstack/compiler-test-utils/dev-server'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

export interface StartDevServerOptions extends Omit<
  DevServerOptions,
  'dir' | 'plugins'
> {
  plugins?:
    | Array<PluginOption>
    | ((app: { root: string }) => Array<PluginOption>)
  /** `tanstackStart(options)`; entries, router and root route are stubs unless the app has them (`startPluginFiles`). */
  start?: TanStackStartViteInputConfig
  /** Default `react`; a Solid or Vue app's own Vite plugin comes from `plugins`. */
  framework?: StartFramework
  startLast?: boolean
}

export const startServerEntryFiles = {
  'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
}

/** Files of an app whose server code runs in a real request (`inDevRequest`); an own router needs the probe route. */
export const startRequestFiles = {
  ...startServerEntryFiles,
  ...requestFiles('@tanstack/react-router'),
}

export async function inDevRequest<T>(
  server: Pick<DevServer, 'import'>,
  run: () => T | Promise<T>,
): Promise<Awaited<T>> {
  const serverEntry = (await server.import('/harness/server-entry.ts')).default
  return await inProbeRequest(
    (url) => serverEntry.fetch(new Request(new URL(url, 'http://localhost'))),
    async () => await run(),
  )
}

/** Calls `fn` (or its URL) as a same-origin page does, by its public `url` (SPEC J4.1). */
export async function callServerFn(
  server: Pick<DevServer, 'import'>,
  fn: { url?: unknown } | string | undefined,
  data?: unknown,
): Promise<unknown> {
  const { createClientRpc } = await server.import(
    '@tanstack/react-start/client-rpc',
  )
  const serverEntry = (await server.import('/harness/server-entry.ts')).default
  const fetch = (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    headers.set('sec-fetch-site', 'same-origin')
    return serverEntry.fetch(
      new Request(new URL(url, 'http://localhost'), { ...init, headers }),
    )
  }
  const reply = (await inDevRequest(server, () => {
    const base = createClientRpc('').url as string
    const url = typeof fn === 'string' ? fn : fn?.url
    if (
      typeof url !== 'string' ||
      !url.startsWith(base) ||
      url.length === base.length
    ) {
      throw new Error(`not a server fn URL: ${String(url)}`)
    }
    return createClientRpc(url.slice(base.length))({
      data,
      method: 'GET',
      fetch,
    })
  })) as { result: unknown } | { error: unknown }
  if ('error' in reply) {
    throw reply.error
  }
  return reply.result
}

export const startPluginFiles = {
  'harness/client-entry.ts': `export {}\n`,
  'harness/server-entry.ts': `export {}\n`,
  'src/router.ts': `export const getRouter = () => undefined\n`,
  'src/routes/__root.tsx': rootRouteFile('@tanstack/react-router'),
}

export function startPlugin(
  root: string,
  start: TanStackStartViteInputConfig,
  framework: StartFramework = 'react',
) {
  const entries = {
    client: path.join(root, 'harness/client-entry.ts'),
    server: path.join(root, 'harness/server-entry.ts'),
  }
  return startPlugins(framework, root, start, entries)
}

/** Closed when the current test finishes. */
export function startDevServer(
  options: StartDevServerOptions,
): Promise<DevServer> {
  return closeAtEnd(() => openDevServer(options))
}

export function startDevServerShared(
  options: StartDevServerOptions,
): Promise<DevServer> {
  return openDevServer(options)
}

function openDevServer(options: StartDevServerOptions): Promise<DevServer> {
  const {
    files,
    plugins = [],
    start = {},
    framework = 'react',
    startLast = false,
    ...devServerOptions
  } = options
  return createDevServer({
    dir: harnessDir,
    prefix: '.start-dev-server-',
    ...devServerOptions,
    files: {
      ...startPluginFiles,
      'src/routes/__root.tsx': rootRouteFile(`@tanstack/${framework}-router`),
      ...files,
    },
    symlinks: {
      ...startRuntimeLinks(framework),
      ...devServerOptions.symlinks,
    },
    plugins: ({ root }) => {
      const appPlugins =
        typeof plugins === 'function' ? plugins({ root }) : plugins
      const others = [
        ...(framework === 'react' &&
        !pluginNames(appPlugins).some((name) => name.startsWith('vite:react'))
          ? [react()]
          : []),
        ...appPlugins,
      ]
      const startPlugins = startPlugin(root, start, framework)
      return startLast ? [...others, startPlugins] : [startPlugins, ...others]
    },
  })
}
