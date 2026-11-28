/**
 * A Vite dev server of a temporary Start app with the plugins its
 * `vite.config.ts` would list: `tanstackStart()` of the built framework
 * package and the app's others (React gets `@vitejs/plugin-react` unless the
 * test gives it), over the real `@tanstack/react-start`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginNames } from '@tanstack/compiler-test-utils/build-harness'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import react from '@vitejs/plugin-react'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { startRuntimeLinks } from './build-harness'
import { inProbeRequest, requestFiles } from './request-probe'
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
  /** Other plugins of the app, or a function of the app root returning them. */
  plugins?:
    | Array<PluginOption>
    | ((app: { root: string }) => Array<PluginOption>)
  /** `tanstackStart(options)`; entries, router and root route are stubs unless the app has them (`startPluginFiles`). */
  start?: TanStackStartViteInputConfig
  /** Default `react`; a Solid or Vue app's own Vite plugin comes from `plugins`. */
  framework?: StartFramework
  /** Lists Start's plugin after the app's others (default: first). */
  startLast?: boolean
}

/** Start's default server entry, for an app whose server handles HTTP requests. */
export const startServerEntryFiles = {
  'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
}

/**
 * The files of an app whose server code a test runs inside a real request
 * (`inDevRequest`). An app's own router must have the probe route.
 */
export const startRequestFiles = {
  ...startServerEntryFiles,
  ...requestFiles('@tanstack/react-router'),
}

/** Runs `run` inside a real probe request of a dev server whose app has `startRequestFiles`. */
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

/**
 * Calls the server fn `fn` (or its URL) of a dev server whose app has
 * `startRequestFiles` as a same-origin page does, by its public `url` (SPEC
 * J4.1, never metadata fields, §5.19). Gives the decoded result or throws the
 * decoded error.
 */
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
  // The client RPC reads Start's options from the request context.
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

/** The files the harness adds to every app, unless the app has them. */
export const startPluginFiles = {
  'harness/client-entry.ts': `export {}\n`,
  'harness/server-entry.ts': `export {}\n`,
  'src/router.ts': `export const getRouter = () => undefined\n`,
  'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
}

/** Start's Vite plugins of an app at `root`, with the harness's entries where the app has none. */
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

/** A Start dev server on an app of `files`, closed when the current test finishes. */
export function startDevServer(
  options: StartDevServerOptions,
): Promise<DevServer> {
  return closeAtEnd(() => openDevServer(options))
}

/** `startDevServer` for a server several tests share: the caller closes it. */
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
