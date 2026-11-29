/**
 * React Start apps with RSC enabled, on Vite (`@vitejs/plugin-rsc`) and
 * Rsbuild: dev servers, production builds with preview servers, and page
 * helpers. The built `@tanstack/react-start` is linked into each app.
 */
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import rsc from '@vitejs/plugin-rsc'
import { pluginReact } from '@rsbuild/plugin-react'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import {
  createRsbuildDevServer,
  trackCompiles,
} from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import {
  createApp,
  pluginNames,
  setNodeEnv,
  stripAnsi,
  withBuildEnvironment,
} from '@tanstack/compiler-test-utils/build-harness'
import { createBuilder, mergeConfig, preview } from 'vite'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { expect } from 'vitest'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type { Page } from '@tanstack/compiler-test-utils/test'
import type {
  DevServer,
  DevServerOptions,
} from '@tanstack/compiler-test-utils/dev-server'
import type {
  RsbuildDevServer,
  RsbuildDevServerOptions,
} from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

/** Node's own `import()`, outside Vitest's module runner. */
const nativeImport = createRequire(import.meta.url)(
  '../../../compiler-test-utils/src/native-import.cjs',
) as (specifier: string) => Promise<Record<string, any>>

/** The installed `tanstackStart` export, resolved as an app resolves it. */
async function tanstackStartPlugin(
  parent: string | undefined,
  bundler: 'vite' | 'rsbuild',
  native = false,
): Promise<(options?: Record<string, unknown>) => unknown> {
  const app = await createApp({
    dir: harnessDir,
    parent,
    prefix: '.rsc-plugin-import-',
    files: {
      'plugin.mjs': `export { tanstackStart } from '@tanstack/react-start/plugin/${bundler}'`,
    },
    symlinks: workspacePackageLinks(['@tanstack/react-start']),
  })
  try {
    const url = pathToFileURL(path.join(app.root, 'plugin.mjs')).href
    const loaded = native
      ? await nativeImport(url)
      : await import(/* @vite-ignore */ url)
    return loaded.tanstackStart
  } finally {
    await app.dispose()
  }
}

/** The router entry and the document root route every app has. */
export const rscAppFiles = {
  'src/router.tsx': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export function getRouter() {
  return createRouter({ routeTree })
}
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
}

export interface RscDevServerOptions extends Omit<
  DevServerOptions,
  'dir' | 'parent' | 'plugins'
> {
  start?: Record<string, unknown>
}

/** A Vite dev server on an RSC app of `files` over `rscAppFiles`. */
export async function openRscDevServer(
  options: RscDevServerOptions,
  parent?: string,
): Promise<DevServer> {
  const { files, start, config, ...devServerOptions } = options
  const tanstackStart = await tanstackStartPlugin(parent, 'vite')
  return createDevServer({
    dir: harnessDir,
    parent,
    prefix: '.rsc-dev-server-',
    ...devServerOptions,
    files: { ...rscAppFiles, ...files },
    symlinks: {
      ...workspacePackageLinks([
        '@tanstack/react-start',
        '@tanstack/react-start-rsc',
      ]),
      ...devServerOptions.symlinks,
    },
    config: mergeConfig(
      {
        appType: 'custom',
        // Pre-bundled up front: a discovery mid-test reloads the page.
        optimizeDeps: {
          include: [
            '@tanstack/react-router > @tanstack/router-core > seroval',
            '@tanstack/react-router > @tanstack/router-core > seroval-plugins/web',
            '@tanstack/react-start > @tanstack/start-server-core > cookie-es',
            '@vitejs/plugin-rsc/vendor/react-server-dom/client.browser',
          ],
        },
      },
      config ?? {},
    ),
    plugins: [
      tanstackStart({ ...start, rsc: { enabled: true } }) as never,
      rsc(),
      react(),
    ],
  })
}

export interface RscPreviewServer {
  root: string
  url: string
  messages: Array<string>
  close: () => Promise<void>
}

export interface RscBuildOptions {
  files: Record<string, string>
  start?: Record<string, unknown>
  config?: Record<string, unknown>
}

/** A production `buildApp()`; `built` is its rejection, or null. */
async function buildRscApp(options: RscBuildOptions, parent?: string) {
  const tanstackStart = await tanstackStartPlugin(parent, 'vite')
  const app = await createApp({
    dir: harnessDir,
    parent,
    prefix: '.rsc-preview-server-',
    files: { ...rscAppFiles, ...options.files },
    symlinks: workspacePackageLinks([
      '@tanstack/react-start',
      '@tanstack/react-start-rsc',
    ]),
  })
  const config = () =>
    mergeConfig(
      {
        root: app.root,
        configFile: false,
        logLevel: 'warn',
        plugins: [
          tanstackStart({ ...options.start, rsc: { enabled: true } }),
          rsc(),
          react(),
        ],
      },
      options.config ?? {},
    )
  const reported: Array<ChannelDiagnostic> = []
  const built = await withBuildEnvironment('production', reported, async () => {
    const builder = await createBuilder(config())
    await builder.buildApp()
  }).then(
    () => null,
    (error: unknown) => error,
  )
  const messages = reported.map(({ text }) => text)
  return { app, config, messages, built }
}

/**
 * A production build served by `vite preview`, with `NODE_ENV=production`
 * until `close()`.
 */
export async function openRscPreviewServer(
  options: RscBuildOptions,
  parent?: string,
): Promise<RscPreviewServer> {
  const { app, config, messages, built } = await buildRscApp(options, parent)
  if (built !== null) {
    await app.dispose()
    throw built
  }
  const nodeEnv = setNodeEnv('production')
  const server = await preview({
    ...config(),
    // Not `port: 0`: Vite 8 probes a port and binds it later.
    preview: { host: '127.0.0.1' },
  }).catch(async (error: unknown) => {
    setNodeEnv(nodeEnv)
    await app.dispose()
    throw error
  })
  const close = async () => {
    try {
      await server.close()
    } finally {
      setNodeEnv(nodeEnv)
      await app.dispose()
    }
  }
  const url = server.resolvedUrls?.local[0]
  if (!url) {
    await close()
    throw new Error('the preview server does not listen')
  }
  return { root: app.root, url, messages, close }
}

/** The colourless rejection message of a build that must fail. */
export async function failedRscBuild(
  options: RscBuildOptions,
): Promise<{ error: string }> {
  const { app, built } = await buildRscApp(options)
  await app.dispose()
  if (built === null) {
    throw new Error('the build succeeded')
  }
  return {
    error: stripAnsi(built instanceof Error ? built.message : String(built)),
  }
}

export function openRscBuild(
  { bundler, ...options }: RscBuildOptions & { bundler: 'vite' | 'rsbuild' },
  parent?: string,
): Promise<RscPreviewServer> {
  return bundler === 'vite'
    ? openRscPreviewServer(options, parent)
    : openRscRsbuildPreviewServer(options, parent)
}

const watchTimeout = 60_000

interface RsbuildApi {
  createRsbuild: (options: {
    cwd: string
    rsbuildConfig: Record<string, unknown>
  }) => Promise<{
    build: (options?: {
      watch?: boolean
    }) => Promise<{ close: () => Promise<void> }>
    preview: (options?: { getPortSilently?: boolean }) => Promise<{
      urls: Array<string>
      server: { close: () => Promise<void> }
    }>
  }>
}

/** The `@rsbuild/core` copy `@tanstack/compiler-test-utils` runs. */
async function rsbuildApi(): Promise<RsbuildApi> {
  const harness = createRequire(import.meta.url).resolve(
    '@tanstack/compiler-test-utils/rsbuild-dev-server',
  )
  const rsbuild = createRequire(harness).resolve('@rsbuild/core')
  return (await import(
    /* @vite-ignore */ pathToFileURL(rsbuild).href
  )) as RsbuildApi
}

/**
 * An Rsbuild production build served as `rsbuild preview` does, from the
 * app's directory, with `NODE_ENV=production` until `close()`. A failed
 * build rejects with an `AggregateError` of its errors.
 */
export async function openRscRsbuildPreviewServer(
  options: RscRsbuildBuildOptions,
  parent?: string,
): Promise<RscPreviewServer & { errors: Array<string> }> {
  // Node-loaded: the preview middleware imports the built server with Node
  const tanstackStart = await tanstackStartPlugin(parent, 'rsbuild', true)
  const { createRsbuild } = await rsbuildApi()
  const app = await createApp({
    dir: harnessDir,
    parent,
    prefix: '.rsc-rsbuild-preview-server-',
    files: { ...rscAppFiles, ...options.files },
    symlinks: workspacePackageLinks([
      '@tanstack/react-start',
      '@tanstack/react-start-rsc',
    ]),
  })
  const reported: Array<ChannelDiagnostic> = []
  const compileErrors: Array<string> = []
  const compileWarnings: Array<string> = []
  const compiles = trackCompiles()
  const compileErrorsPlugin = {
    name: 'rsc-preview-harness:compile-errors',
    setup(api: {
      onAfterCreateCompiler: (
        callback: (params: {
          compiler: Parameters<typeof compiles.track>[0]
        }) => void,
      ) => void
      onAfterBuild: (callback: () => void) => void
      onAfterEnvironmentCompile: (
        callback: (params: {
          stats?: {
            toJson: (options: object) => {
              errors?: Array<{ message: string }>
              warnings?: Array<{ message: string }>
            }
          }
        }) => void,
      ) => void
    }) {
      api.onAfterEnvironmentCompile(({ stats }) => {
        const json = stats?.toJson({ all: false, errors: true, warnings: true })
        for (const error of json?.errors ?? []) {
          compileErrors.push(error.message)
        }
        for (const warning of json?.warnings ?? []) {
          compileWarnings.push(warning.message)
        }
      })
      api.onAfterCreateCompiler(({ compiler }) => compiles.track(compiler))
      api.onAfterBuild(() => compiles.done())
    },
  }
  const cwd = process.cwd()
  process.chdir(app.root)
  try {
    const rsbuild = () =>
      createRsbuild({
        cwd: app.root,
        rsbuildConfig: {
          logLevel: 'silent',
          plugins: [
            pluginReact(),
            tanstackStart({
              ...options.start,
              rsc: { enabled: true },
            }) as never,
            compileErrorsPlugin as never,
          ],
          tools: { ...options.tools, htmlPlugin: false },
          performance: options.performance,
          server: { host: '127.0.0.1' },
          // Absolute: the preview middleware resolves it against the cwd
          output: { distPath: { root: path.join(app.root, 'dist') } },
        },
      })
    await withBuildEnvironment('production', reported, async () => {
      const instance = await rsbuild()
      if (options.watchWith) {
        const watching = await instance.build({ watch: true })
        try {
          await compiles.first(watchTimeout)
          compileErrors.length = 0
          compileWarnings.length = 0
          await compiles.edit(app.root, options.watchWith, watchTimeout)
          if (compileErrors.length > 0) {
            throw new Error('the rebuild failed')
          }
        } finally {
          await watching.close()
        }
        return
      }
      const built = await instance.build()
      await built.close()
      if (options.rebuildWith) {
        for (const [file, content] of Object.entries(options.rebuildWith)) {
          await writeFile(path.join(app.root, file), content)
        }
        const rebuilt = await instance.build()
        await rebuilt.close()
      }
      if (options.buildAgainWith) {
        for (const [file, content] of Object.entries(options.buildAgainWith)) {
          await writeFile(path.join(app.root, file), content)
        }
        const again = await (await rsbuild()).build()
        await again.close()
      }
    }).catch((error: unknown) => {
      throw new AggregateError(
        [
          ...compileErrors,
          ...reported
            .filter(({ severity }) => severity === 'error')
            .map(({ text }) => text),
        ],
        error instanceof Error ? error.message : String(error),
        { cause: error },
      )
    })
    const nodeEnv = setNodeEnv('production')
    const { server, urls } = await rsbuild()
      .then((built) => built.preview({ getPortSilently: true }))
      .catch((error: unknown) => {
        setNodeEnv(nodeEnv)
        throw error
      })
    const close = async () => {
      try {
        await server.close()
      } finally {
        setNodeEnv(nodeEnv)
        await app.dispose()
      }
    }
    const url = urls[0]
    if (!url) {
      await close()
      throw new Error('the preview server does not listen')
    }
    return {
      root: app.root,
      url,
      messages: [...reported.map(({ text }) => text), ...compileWarnings],
      errors: reported
        .filter(({ severity }) => severity === 'error')
        .map(({ text }) => text),
      close,
    }
  } catch (error) {
    await app.dispose()
    throw error
  } finally {
    process.chdir(cwd)
  }
}

export interface RscRsbuildBuildOptions {
  files: Record<string, string>
  start?: Record<string, unknown>
  tools?: Record<string, unknown>
  /** Written after the first build; a second `build()` is served. */
  rebuildWith?: Record<string, string>
  /** Written once a `build --watch` built; the rebuild is served. */
  watchWith?: Record<string, string>
  /** Written after the first build; a new Rsbuild instance builds again. */
  buildAgainWith?: Record<string, string>
  performance?: Record<string, unknown>
}

export interface RscRsbuildDevServerOptions extends Omit<
  RsbuildDevServerOptions,
  'dir' | 'parent' | 'plugins' | 'entry'
> {
  start?: Record<string, unknown>
  /** The app root is the working directory, as `rsbuild dev` (default `true`). */
  inAppDirectory?: boolean
}

/**
 * An Rsbuild dev server on an RSC app of `files` over `rscAppFiles`. Its
 * `close()` also closes the server its last `restart()` started.
 */
export async function openRscRsbuildDevServer(
  options: RscRsbuildDevServerOptions,
  parent?: string,
): Promise<RsbuildDevServer> {
  const {
    files,
    start,
    config,
    inAppDirectory = true,
    ...devServerOptions
  } = options
  const tanstackStart = await tanstackStartPlugin(parent, 'rsbuild')
  const cwd = process.cwd()
  let closeLatest = () => Promise.resolve()
  const inTestDirectory = async (
    open: () => Promise<RsbuildDevServer>,
  ): Promise<RsbuildDevServer> => {
    try {
      const server = await open()
      const { restart } = server
      closeLatest = server.close
      return Object.assign(server, {
        restart: () => inTestDirectory(restart),
      })
    } finally {
      process.chdir(cwd)
    }
  }
  const server = await inTestDirectory(() =>
    createRsbuildDevServer({
      dir: harnessDir,
      parent,
      prefix: '.rsc-rsbuild-dev-server-',
      ...devServerOptions,
      entry: 'src/router.tsx',
      files: { ...rscAppFiles, ...files },
      symlinks: {
        ...workspacePackageLinks([
          '@tanstack/react-start',
          '@tanstack/react-start-rsc',
        ]),
        ...devServerOptions.symlinks,
      },
      config: {
        ...config,
        tools: {
          htmlPlugin: false,
          ...config?.tools,
        },
      },
      plugins: () => [
        ...(pluginNames(config?.plugins).includes('rsbuild:react')
          ? []
          : [pluginReact()]),
        {
          name: 'rsc-app:working-directory',
          setup(api) {
            if (inAppDirectory) {
              process.chdir(api.context.rootPath)
            }
          },
        },
        tanstackStart({ ...start, rsc: { enabled: true } }) as never,
      ],
    }),
  )
  const { close } = server
  return Object.assign(server, {
    // the restarted server first: the first's close removes the app
    close: async () => {
      await closeLatest()
      await close()
    },
  })
}

const pageErrors = new WeakMap<Page, Array<string>>()

/** Opens `pathname` of a server in `page` and records the page's errors. */
export async function visit(
  page: Page,
  server: { url?: string },
  pathname: string,
): Promise<Page> {
  if (!server.url) {
    throw new Error('the dev server does not listen: start it with `browser`')
  }
  if (!pageErrors.has(page)) {
    const errors: Array<string> = []
    page.on('pageerror', (error) => {
      errors.push(error.stack ?? error.message)
    })
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        !message.location().url.endsWith('/favicon.ico')
      ) {
        errors.push(message.text())
      }
    })
    pageErrors.set(page, errors)
  }
  await page.goto(new URL(pathname, server.url).href)
  return page
}

export const errorsOf = (page: Page) => pageErrors.get(page) ?? []

/** The text of `selector` once it matches `answered`, within 15 s. */
export async function answeredText(
  page: Page,
  selector: string,
  answered: RegExp,
): Promise<string> {
  const answer = page.locator(selector).first().filter({ hasText: answered })
  await answer.waitFor({ state: 'attached', timeout: 15_000 })
  return (await answer.textContent()) ?? ''
}

/** Waits until the app hydrated (the root route's `useHydrated()`). */
export function waitForHydration(page: Page): Promise<void> {
  return page
    .locator('[data-testid=hydrated]', { hasText: /^hydrated$/ })
    .waitFor()
}

const stringEscapes: Record<string, string | undefined> = {
  n: '\n',
  r: '\r',
  b: '\b',
  t: '\t',
  f: '\f',
  x3C: '<',
  u2028: ' ',
  u2029: ' ',
}

/**
 * The decoded text of each RSC stream in server-rendered HTML (Seroval
 * `$R[id].next("…")` records). A word can straddle two records: search
 * the decoded text, not the HTML.
 */
export function rscStreams(html: string): Array<string> {
  const streams = new Map<string, Array<Buffer>>()
  for (const [, id, literal] of html.matchAll(
    /\$R\[(\d+)\]\.next\("((?:[^"\\]|\\.)*)"\)/g,
  )) {
    const value = literal!.replace(
      /\\(x3C|u2028|u2029|[\s\S])/g,
      (_, escaped: string) => stringEscapes[escaped] ?? escaped,
    )
    if (value[0] !== 't' && value[0] !== 'b') {
      throw new Error(`$R[${id}]: not an encoded chunk: ${value.slice(0, 40)}`)
    }
    const chunk = Buffer.from(
      value.slice(1),
      value[0] === 't' ? 'utf8' : 'base64',
    )
    streams.set(id!, [...(streams.get(id!) ?? []), chunk])
  }
  return [...streams.values()].map((chunks) =>
    Buffer.concat(chunks).toString('utf8'),
  )
}

/** Waits until Start's dev-only `/@tanstack-start/styles.css` link is gone. */
export async function devStylesGone(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelector('link[href*="/@tanstack-start/styles.css"]') ===
      null,
    undefined,
    { timeout: 15_000 },
  )
}

export function computedStyle(
  page: Page,
  selector: string,
  property: string,
): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name),
      property,
    )
}

/** Waits up to `timeout` ms for the computed `property` to be `expected`. */
export async function waitForStyle(
  page: Page,
  selector: string,
  property: string,
  expected: string,
  timeout = 15_000,
): Promise<void> {
  await expect
    .poll(() => computedStyle(page, selector, property), { timeout })
    .toBe(expected)
}
