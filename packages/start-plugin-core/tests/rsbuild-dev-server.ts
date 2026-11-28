/**
 * Rsbuild dev-server harness of the Start compiler: an Rsbuild dev server
 * with the plugins a Start app's `rsbuild.config.ts` lists, `tanstackStart()`
 * of the built framework package (`@tanstack/react-start/plugin/rsbuild`, or
 * `@tanstack/solid-start`'s; see `start-plugins.ts`: client and SSR
 * environments, SSR as the server fn provider) and a React app's
 * `@rsbuild/plugin-react` (unless the test gives it), on a temporary app,
 * through the shared Rsbuild dev-server harness
 * (`@tanstack/compiler-test-utils/rsbuild-dev-server`). Rspack loads Start's
 * loaders from the package, as in an installed app.
 * `@tanstack/react-start` is the real package (`startRuntimeLinks` of the
 * build harness). `runInClient()` and `runRsbuildClient()` run the emitted
 * client code in a real browser page of the dev server (started with
 * `clientPage`). The temporary apps stand in for apps in this directory
 * (`@tanstack/compiler-test-utils/app-directory`).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { pluginNames } from '@tanstack/compiler-test-utils/build-harness'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import { pluginReact } from '@rsbuild/plugin-react'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { vi } from 'vitest'
import { SettleTimeout } from '@tanstack/compiler-test-utils/run-node'
import { startRuntimeLinks } from './build-harness'
import { startRsbuildPluginFactory, withHarnessEntries } from './start-plugins'
import type { StartFramework } from './start-plugins'
import type { TanStackStartInputConfig } from '../src'
import type { TanStackStartRsbuildInputConfig } from '../src/rsbuild'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type {
  RsbuildDevServer,
  RsbuildDevServerOptions,
} from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

/**
 * Starts an Rsbuild dev server with Start's whole Rsbuild plugin
 * (`startRsbuildStartDevServer`) on an app of `files` (its entry
 * `src/entry.ts`), with Start's `importProtection` option when given: the
 * import-protection tests' shorthand of `start`.
 */
export function startRsbuildDevServer(
  options: Omit<RsbuildDevServerOptions, 'dir' | 'plugins'> & {
    importProtection?: TanStackStartInputConfig['importProtection']
  },
): Promise<RsbuildDevServer> {
  const { importProtection, ...devServerOptions } = options
  return startRsbuildStartDevServer({
    ...devServerOptions,
    start: { ...(importProtection && { importProtection }) },
  })
}

/**
 * What a page loads to start the app: the initial JavaScript files of the
 * `client` environment's entry, by URL path on the dev server, as its last
 * compile emitted them, and whether they are ES modules.
 */
interface ClientEntry {
  files: Array<string>
  module: boolean
}

const clientEntries = new WeakMap<object, ClientEntry>()

/**
 * `first`, whose `close` also closes the servers its restarts start
 * (Rsbuild's `restart` starts a new server on the same app), newest first,
 * once a restart still starting has settled. A close that fails does not
 * skip the older ones.
 */
function closingRestarts(first: RsbuildDevServer): RsbuildDevServer {
  const closes: Array<() => Promise<void>> = []
  let restarting: Promise<unknown> | undefined
  const close = async () => {
    await restarting?.catch(() => {})
    const failures: Array<unknown> = []
    for (const closeOne of closes.splice(0).reverse()) {
      await closeOne().catch((error: unknown) => failures.push(error))
    }
    if (failures.length > 0) {
      throw failures[0]
    }
  }
  const own = (server: RsbuildDevServer): RsbuildDevServer => {
    closes.push(server.close)
    const restart = server.restart
    return Object.assign(server, {
      restart: () => (restarting = restart().then(own)),
      close,
    })
  }
  return own(first)
}

function withClientEntry(server: RsbuildDevServer, entry: ClientEntry) {
  clientEntries.set(server, entry)
  return server
}

/**
 * The initial JavaScript files of the `client` environment's entry as its
 * last compile emitted them (Rspack's stats entrypoints, the configured
 * input), relative to the client output directory: the files a page loads
 * first. A dev server of this harness only.
 */
export function clientEntryFiles(
  server: Pick<RsbuildDevServer, 'url'>,
): Array<string> {
  const entry = clientEntries.get(server)
  if (!entry) {
    throw new Error('not a dev server of this harness')
  }
  return entry.files.map((file) => file.replace(/^\/+/, ''))
}

/**
 * The errors a dev server reported on every channel (the compilations, the
 * console, the process streams; SPEC §5.7) since `since` (a length of its
 * `diagnostics`), by text: what "nothing failed" reads.
 */
export function reportedErrors(
  server: Pick<RsbuildDevServer, 'diagnostics'>,
  since = 0,
): Array<string> {
  return server.diagnostics
    .slice(since)
    .filter(({ severity }) => severity === 'error')
    .map(({ text }) => text)
}

/**
 * Records the `ClientEntry` of each compile of the `client` environment,
 * from Rspack's stats (its entrypoints and public path).
 */
function recordClientEntry(entry: ClientEntry): RsbuildPlugin {
  return {
    name: 'test:client-entry',
    setup(api) {
      api.onAfterEnvironmentCompile(({ stats, environment }) => {
        if (environment.name !== 'client' || !stats) {
          return
        }
        const json = stats.toJson({
          all: false,
          entrypoints: true,
          publicPath: true,
        })
        const publicPath =
          json.publicPath && json.publicPath !== 'auto' ? json.publicPath : '/'
        entry.files = Object.values(json.entrypoints ?? {})
          .flatMap((entrypoint) => entrypoint.assets ?? [])
          .map((asset) => asset.name)
          .filter((name) => /\.[cm]?js$/.test(name))
          .map((name) => `${publicPath.replace(/\/?$/, '/')}${name}`)
        entry.module = environment.config.output.module === true
      })
    },
  }
}

/**
 * Starts an Rsbuild dev server with Start's whole Rsbuild plugin
 * (`tanstackStart()` of `@tanstack/react-start/plugin/rsbuild`) and
 * `pluginReact()` (unless `config.plugins` has it): client and SSR
 * environments, SSR as the server fn provider, and the generated server fn
 * resolver. Both entries (given to Start as `client.entry` and
 * `server.entry` unless the app has its own) import `src/entry.ts`; the
 * server entry is Start's default one (`@tanstack/react-start/server-entry`,
 * the app's HTTP handler, which reaches the server fns through Start's own
 * resolver). `src/router.ts` and `src/routes/__root.tsx` are stubs unless
 * the app has them. With `framework: 'solid'`, Start's plugin is
 * `@tanstack/solid-start`'s and the built `@tanstack/solid-start` and
 * `@tanstack/solid-router` are linked (Solid's JSX plugins come from
 * `config`); `vue` the same with Vue's packages and `vue` (`@rsbuild/plugin-vue`
 * from `config`, and the app's own root route over `@tanstack/vue-router`).
 */
export function startRsbuildStartDevServer(
  options: RsbuildStartDevServerOptions,
): Promise<RsbuildDevServer> {
  return closeAtEnd(() => openRsbuildStartDevServer(options))
}

/** `startRsbuildStartDevServer` for a server several tests share: the caller closes it. */
export function startRsbuildStartDevServerShared(
  options: RsbuildStartDevServerOptions,
): Promise<RsbuildDevServer> {
  return openRsbuildStartDevServer(options)
}

type RsbuildStartDevServerOptions = Omit<
  RsbuildDevServerOptions,
  'dir' | 'plugins'
> & {
  /** The app's Start options (`tanStackStart(options)`). */
  start?: TanStackStartRsbuildInputConfig
  /** The Start framework package of the app (default `react`). */
  framework?: StartFramework
  /**
   * Lists Start's plugin after the plugins of `config` (e.g. Solid's), as
   * an app whose `rsbuild.config.ts` lists `tanstackStart()` last.
   * Default: first.
   */
  startLast?: boolean
}

async function openRsbuildStartDevServer(
  options: RsbuildStartDevServerOptions,
): Promise<RsbuildDevServer> {
  const {
    files,
    start,
    framework = 'react',
    startLast = false,
    ...devServerOptions
  } = options
  // Start last: the plugins of `config` go before it in the plugin list
  // (the merged `config` would append them after it)
  const { plugins: configPlugins, ...configRest } =
    devServerOptions.config ?? {}
  const config = startLast ? configRest : devServerOptions.config
  const entry: ClientEntry = { files: [], module: false }
  const tanstackStart = await startRsbuildPluginFactory(framework)
  return createRsbuildDevServer({
    dir: harnessDir,
    prefix: '.start-rsbuild-start-dev-server-',
    ...devServerOptions,
    config,
    symlinks: {
      ...startRuntimeLinks(framework),
      ...devServerOptions.symlinks,
    },
    files: {
      'harness/client-entry.ts': `import '../src/entry'\n`,
      'harness/server-entry.ts': `import '../src/entry'
export { default } from '@tanstack/${framework}-start/server-entry'
`,
      'src/router.ts': `export const getRouter = () => undefined\n`,
      'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
      ...files,
    },
    plugins: ({ root }) => {
      const entries = {
        client: path.join(root, 'harness/client-entry.ts'),
        server: path.join(root, 'harness/server-entry.ts'),
      }
      return [
        // A React app's own Rsbuild plugin, as in every React Start app,
        // unless the test gives it
        ...(framework === 'react' &&
        !pluginNames(devServerOptions.config?.plugins).includes('rsbuild:react')
          ? [pluginReact()]
          : []),
        // (the app's plugin instances, as `config` lists them)
        ...(startLast ? ((configPlugins ?? []) as Array<RsbuildPlugin>) : []),
        tanstackStart(withHarnessEntries(root, start ?? {}, entries)),
        recordClientEntry(entry),
      ]
    },
  }).then((server) => closingRestarts(withClientEntry(server, entry)))
}

/**
 * Options of a dev server whose client code a test runs (`runInClient`,
 * `runRsbuildClient`): the dev server serves the app to real browser pages
 * over HTTP (`browser`), without HMR, as the other tests of its output
 * expect (a test of hot updates sets `hmr: true` after these).
 */
/**
 * `src/hmr-sync.ts` of an Rsbuild app (`clientCompileSync`): the page's
 * client code tells the hash of the compile whose modules it runs (Rspack's
 * `__webpack_hash__`, which a hot update moves forward).
 */
export const clientCompileModule = `declare const __webpack_hash__: string
if (typeof window !== 'undefined') {
  ;(window as any).__harnessHash = () => __webpack_hash__
}
`

/**
 * Whether a page of an Rsbuild dev server took in what the server sent it:
 * it runs the client's last compile (a hot update, or the document of a
 * reload) with its document complete, `ready()` and nothing in flight. The
 * app's client code imports `clientCompileModule`; `plugin` records the
 * hash of each client compile.
 */
export function clientCompileSync() {
  let clientHash: string | undefined
  const state = (page: BrowserPage) =>
    page.page
      .evaluate(() => [
        (window as any).__harnessHash?.() as string | undefined,
        document.readyState,
      ])
      // The page is between two documents
      .catch(() => [undefined, 'loading'])
  return {
    plugin: {
      name: 'test:client-hash',
      setup(api) {
        api.onAfterEnvironmentCompile(({ stats, environment }) => {
          if (environment.name === 'client' && stats) {
            clientHash = stats.hash ?? undefined
          }
        })
      },
    } satisfies RsbuildPlugin as RsbuildPlugin,
    clientHash: () => clientHash,
    settlePage: (
      page: BrowserPage,
      inFlight: () => number,
      ready: () => Promise<boolean> = () => Promise.resolve(true),
    ) =>
      vi.waitFor(
        async () => {
          const [hash, readyState] = await state(page)
          if (
            hash !== clientHash ||
            readyState !== 'complete' ||
            !(await ready()) ||
            inFlight() > 0
          ) {
            throw new SettleTimeout(
              `the page did not run the client's last compile ${clientHash}: ${JSON.stringify(await state(page))}`,
            )
          }
        },
        { timeout: 10_000, interval: 25 },
      ),
  }
}

export const clientPage = { browser: true, hmr: false } as const

/**
 * Runs in the page before its own code: records what the page's code logs
 * through `console` (by method; an argument with a `message`, e.g. an
 * error, by its message) and the errors it does not catch.
 */
const recorderScript = `(() => {
  const text = (arg) =>
    typeof arg === 'object' && arg !== null && 'message' in arg
      ? String(arg.message)
      : String(arg)
  const calls = []
  const uncaught = []
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[level].bind(console)
    console[level] = (...args) => {
      calls.push({ level, text: args.map(text).join(' ') })
      original(...args)
    }
  }
  addEventListener('error', (event) => {
    uncaught.push(text(event.error ?? event.message))
  })
  addEventListener('unhandledrejection', (event) => {
    uncaught.push(text(event.reason))
  })
  Object.defineProperty(globalThis, '__clientRun', {
    value: { calls, uncaught },
  })
})()`

export interface ClientRun {
  calls: Array<{ level: string; text: string }>
  uncaught: Array<string>
}

/** A page `withRecordedPage` opened, recording from its first statement on. */
export interface RecordedPage {
  page: BrowserPage['page']
  /** What the page's code logged and did not catch so far. */
  record: () => Promise<ClientRun>
  /**
   * Waits a turn of the page's event loop (what its load scheduled ran),
   * then rejects with the errors the page's code did not catch so far.
   */
  settled: () => Promise<void>
}

/** Throws the errors the page's code did not catch so far, if any. */
export function throwUncaught({ uncaught }: Pick<ClientRun, 'uncaught'>) {
  if (uncaught.length > 0) {
    throw new Error(
      `the client code threw while the page loaded:\n${uncaught.join('\n')}`,
    )
  }
}

/**
 * The one client runner of the Start dev-server tests (Vite and Rsbuild):
 * opens `url` in a real browser (Chromium) page that records what its code
 * logs through `console` and the errors it does not catch, from its first
 * statement on (`recorderScript`), runs `run` on it and closes it. `html`:
 * the document of `url` instead of what the server answers.
 */
export async function withRecordedPage<T>(
  url: string,
  options: { html?: string },
  run: (page: RecordedPage) => Promise<T>,
): Promise<T> {
  const browser = await openPage(url, {
    initScript: recorderScript,
    html: options.html,
  })
  const record = () =>
    browser.page.evaluate<ClientRun>('globalThis.__clientRun')
  try {
    return await run({
      page: browser.page,
      record,
      settled: async () => {
        throwUncaught(
          await browser.page.evaluate<ClientRun>(
            `new Promise((resolve) => setTimeout(() => resolve(globalThis.__clientRun)))`,
          ),
        )
      },
    })
  } finally {
    await browser.close()
  }
}

/**
 * Opens a page of a dev server started with `clientPage` (by this harness)
 * (`withRecordedPage`), runs `run` on it once it loaded, and closes it. The
 * page's document loads the initial files of the `client` environment's
 * entry from the dev server, in order, as the HTML of an app does (Start's
 * dev server renders the app's HTML with its server entry, which the
 * harness's apps do not have). Rejects with the errors the page's code did
 * not catch while the page loaded, and when a file did not load.
 *
 * Not for HMR checks: the document is fulfilled by the
 * test, not served by the dev server, so the page's HMR client never
 * connects. Every caller opens a fresh page per run and reads the code a
 * fresh load gives (e.g. `edits.test.ts` after an edit); a check of a
 * hot update needs a document the dev server serves (ctu
 * `rsbuild-plugin-host` `runClient`, or the `browser` mode of ctu's Rsbuild
 * dev server, which serves `index.html`).
 */
async function withClientPage<T>(
  server: Pick<RsbuildDevServer, 'url'>,
  run: (page: RecordedPage) => Promise<T>,
): Promise<T> {
  const entry = clientEntries.get(server)
  if (server.url === undefined || !entry) {
    throw new Error(
      'the client code runs in a browser page: start the dev server with `clientPage`, through this harness',
    )
  }
  if (entry.files.length === 0) {
    throw new Error('the client environment emitted no entry file')
  }
  const scripts = entry.files
    .map(
      (file) =>
        `<script src="${file}"${entry.module ? ' type="module"' : ''} onerror="__clientRun.uncaught.push('could not load ' + this.src)"></script>`,
    )
    .join('\n')
  return withRecordedPage(
    new URL('/__client-run', server.url).href,
    {
      html: `<!doctype html>
<html><head><meta charset="utf-8"></head>
<body><div id="root"></div>
${scripts}
</body></html>`,
    },
    async (page) => {
      await page.settled()
      return run(page)
    },
  )
}

/**
 * Runs `script` (the body of an async function) in the page of the dev
 * server (`withClientPage`; the server started with `clientPage`), once the
 * page loaded the client code. Returns what the script returns (`result`:
 * plain data the page hands over), or the message of what it throws
 * (`error`). (A script must not await an import-protection mock: the mock
 * is a thenable that resolves to itself, which never settles.)
 */
export function runInClient(
  server: Pick<RsbuildDevServer, 'url'>,
  script: string,
): Promise<{ result: unknown } | { error: string }> {
  return withClientPage(server, ({ page }) =>
    page.evaluate<{ result: unknown } | { error: string }>(`(async () => {
  try {
    return { result: await (async () => {\n${script}\n})() }
  } catch (error) {
    return {
      error:
        typeof error === 'object' && error !== null && 'message' in error
          ? String(error.message)
          : String(error),
    }
  }
})()`),
  )
}

/**
 * Loads the client code in the page of the dev server (`withClientPage`; the
 * server started with `clientPage`) and returns what the page's code logged
 * to the console meanwhile, one message per call (an argument with a
 * `message`, e.g. an error, by its message), each prefixed with its console
 * method (`warn: ...`) when `options.levels`.
 */
export function runRsbuildClient(
  server: Pick<RsbuildDevServer, 'url'>,
  options: { levels?: boolean } = {},
): Promise<Array<string>> {
  return withClientPage(server, async ({ record }) => {
    const { calls } = await record()
    return calls.map(
      ({ level, text }) => (options.levels ? `${level}: ` : '') + text,
    )
  })
}
