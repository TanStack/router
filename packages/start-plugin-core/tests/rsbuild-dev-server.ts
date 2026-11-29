/** Rsbuild dev server of a temporary Start app with `tanstackStart()` and (React) `@rsbuild/plugin-react`. */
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
import { rootRouteFile } from './request-probe'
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

interface ClientEntry {
  files: Array<string>
  module: boolean
}

const clientEntries = new WeakMap<object, ClientEntry>()

function closingRestarts(first: RsbuildDevServer): RsbuildDevServer {
  const closes: Array<() => Promise<void>> = []
  const close = async () => {
    for (const closeOne of closes.splice(0).reverse()) {
      await closeOne()
    }
  }
  const own = (server: RsbuildDevServer): RsbuildDevServer => {
    closes.push(server.close)
    const restart = server.restart
    return Object.assign(server, {
      restart: () => restart().then(own),
      close,
    })
  }
  return own(first)
}

export function clientEntryFiles(
  server: Pick<RsbuildDevServer, 'url'>,
): Array<string> {
  const entry = clientEntries.get(server)
  if (!entry) {
    throw new Error('not a dev server of this harness')
  }
  return entry.files.map((file) => file.replace(/^\/+/, ''))
}

export function reportedErrors(
  server: Pick<RsbuildDevServer, 'diagnostics'>,
  since = 0,
): Array<string> {
  return server.diagnostics
    .slice(since)
    .filter(({ severity }) => severity === 'error')
    .map(({ text }) => text)
}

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

/** Closed when the current test finishes; router and root route are stubs unless the app has them. */
export function startRsbuildStartDevServer(
  options: RsbuildStartDevServerOptions,
): Promise<RsbuildDevServer> {
  return closeAtEnd(() => openRsbuildStartDevServer(options))
}

export function startRsbuildStartDevServerShared(
  options: RsbuildStartDevServerOptions,
): Promise<RsbuildDevServer> {
  return openRsbuildStartDevServer(options)
}

type RsbuildStartDevServerOptions = Omit<
  RsbuildDevServerOptions,
  'dir' | 'plugins'
> & {
  start?: TanStackStartRsbuildInputConfig
  framework?: StartFramework
  /** Lists Start's plugin after the plugins of `config` (default: first). */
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
  // the merged `config` would append its plugins after Start's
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
      'src/routes/__root.tsx': rootRouteFile('@tanstack/react-router'),
      ...files,
    },
    plugins: ({ root }) => {
      const entries = {
        client: path.join(root, 'harness/client-entry.ts'),
        server: path.join(root, 'harness/server-entry.ts'),
      }
      return [
        ...(framework === 'react' &&
        !pluginNames(devServerOptions.config?.plugins).includes('rsbuild:react')
          ? [pluginReact()]
          : []),
        ...(startLast ? ((configPlugins ?? []) as Array<RsbuildPlugin>) : []),
        tanstackStart(withHarnessEntries(root, start ?? {}, entries)),
        recordClientEntry(entry),
      ]
    },
  }).then((server) => {
    clientEntries.set(server, entry)
    return closingRestarts(server)
  })
}

export const clientCompileModule = `declare const __webpack_hash__: string
if (typeof window !== 'undefined') {
  ;(window as any).__harnessHash = () => __webpack_hash__
}
`

/** `settlePage` waits until a page runs the client's last compile, complete, `ready()` and idle. */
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

export interface RecordedPage {
  page: BrowserPage['page']
  record: () => Promise<ClientRun>
  /** Waits a turn of the page's event loop, then rejects with the uncaught errors so far. */
  settled: () => Promise<void>
}

export function throwUncaught({ uncaught }: Pick<ClientRun, 'uncaught'>) {
  if (uncaught.length > 0) {
    throw new Error(
      `the client code threw while the page loaded:\n${uncaught.join('\n')}`,
    )
  }
}

/** Opens `url` recording console calls and uncaught errors from the first statement; `html` replaces the document. */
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

/** A page loading the client entry's initial files (not for HMR: the test fulfils the document). */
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

/** Runs `script` in a client page: its `result`, or the message it throws (never await a mock: it never settles). */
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

/** Loads the client code in a client page; its console messages, one per call (`levels`: prefixed `warn: ` etc.). */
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
