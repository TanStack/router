/**
 * The Rsbuild counterpart of `./plugin-host`: the Rsbuild plugins a user
 * configures, given as they are, on an app written to disk, on an Rsbuild dev
 * server (`./rsbuild-dev-server`, Rspack in watch mode):
 * - server code: an entry of a server environment loaded by Rsbuild's own
 *   `environments.<name>.loadBundle(entry)` (`loadServer`);
 * - client code: the page Rsbuild serves for the entry, in the shared
 *   Chromium page of `./browser` (`runClient`: a bundler bundles client
 *   modules, so the page is the unit, not a module URL).
 * Nothing of a compiler is assumed: no loader name, module id or hook
 * placement.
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
  /**
   * Loads an entry (`source.entry` name, default `index`) of a server
   * environment through Rsbuild's `loadBundle` (its own runner, fresh after
   * each compile). An ES module bundle needs Node's
   * `--experimental-vm-modules` in the test process (Vitest `execArgv`);
   * a CommonJS one (`output.module: false`) runs as is.
   */
  loadServer: <T = Record<string, any>>(
    environment: string,
    entryName?: string,
  ) => Promise<T>
  /**
   * Loads the page Rsbuild serves for the entry in the shared Chromium
   * page and runs `script` (an async function body; its JSON value is the
   * result). Needs `client: true`.
   */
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
