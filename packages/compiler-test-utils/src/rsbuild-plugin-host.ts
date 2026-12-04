/**
 * The Rsbuild counterpart of `./plugin-host`: a user's Rsbuild plugins on an
 * Rsbuild dev server (`./rsbuild-dev-server`). Server code loads through
 * `loadBundle` (`loadServer`), client code runs as the entry's page in
 * Chromium (`runClient`).
 */
import { runInPage } from './browser'
import { createRsbuildDevServer } from './rsbuild-dev-server'
import type { PageRun } from './browser'
import type { RsbuildDevServerOptions } from './rsbuild-dev-server'

export interface RsbuildPluginHostOptions extends RsbuildDevServerOptions {
  /** Serves the entry's page to the shared browser page (`runClient`). */
  client?: boolean
}

export interface RsbuildPluginHost {
  /** Loads an entry of a server environment through `loadBundle` (ES modules need `--experimental-vm-modules`). */
  loadServer: <T = Record<string, any>>(
    environment: string,
    entryName?: string,
  ) => Promise<T>
  /** Loads the entry's page and runs `script` (JSON result). Needs `client: true`. */
  runClient: <T = unknown>(script?: string) => Promise<PageRun<T>>
  close: () => Promise<void>
}

/** Writes an app and hosts `plugins` on it (see the module comment). */
export async function createRsbuildPluginHost({
  client = false,
  ...options
}: RsbuildPluginHostOptions): Promise<RsbuildPluginHost> {
  const server = await createRsbuildDevServer({
    prefix: '.rsbuild-plugin-host-',
    ...options,
    browser: client,
  })
  return {
    loadServer: (environment, entryName = 'index') =>
      server.devServer.environments[environment]!.loadBundle(entryName),
    runClient: (script) => runInPage({ pageUrl: server.url!, script }),
    close: server.close,
  }
}
