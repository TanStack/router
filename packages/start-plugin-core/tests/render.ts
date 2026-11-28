/**
 * `<Hydrate>` modules through the public Start plugin: a case module is
 * rendered by the SSR environment with React's `prerenderToNodeStream`,
 * hydrated in a real Chromium page (every gate opened, until quiet), and
 * compared with the uncompiled source on a plain Vite dev server
 * (`renderSource`). Markup is compared semantically (`html`); what loads is
 * read from the page's resource timing (`loaded`, `lazy`). Nothing here
 * names a compiler internal.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { normalizePath } from 'vite'
import { expect } from 'vitest'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { settledSource } from './settled-source'
import { createStartHost } from './start-host'
import type { PluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import type { StartCase, StartHost } from './start-host'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

/** The app modules that render (server) and hydrate (client) a case. */
const renderFiles = {
  'src/harness/render.server.tsx': `import { createElement } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
export const h = createElement
export async function renderToHtml(element: unknown) {
  const errors: Array<unknown> = []
  const { prelude } = await prerenderToNodeStream(element as any, {
    onError: (error: unknown) => {
      errors.push(error)
    },
  })
  let html = ''
  for await (const part of prelude) {
    html += String(part)
  }
  if (errors.length > 0) {
    throw new AggregateError(
      errors,
      'rendering failed: ' +
        errors.map((error) => (error instanceof Error ? error.message : String(error))).join('; '),
    )
  }
  return html
}
`,
  'src/harness/render.client.tsx': `export { createElement as h } from 'react'
export { createRoot, hydrateRoot } from 'react-dom/client'
`,
}

const casesDir = 'src/cases'

/** The app's `tsconfig.json`: `verbatimModuleSyntax` keeps the imports the compilers leave. */
const appTsconfig = (jsx: Record<string, string>) =>
  JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      verbatimModuleSyntax: true,
      ...jsx,
    },
  })
const reactTsconfig = appTsconfig({ jsx: 'react-jsx' })

/** Import protection off: its dev mocks would hide what the compiler ships. */
const startOptions = { importProtection: { enabled: false } }

/** A plain Vite dev server rendering uncompiled modules (no Start plugin). */
export interface ReferenceHost {
  host: PluginHost
  /** Writes a case (files relative to its directory); returns its directory. */
  case: (files: Record<string, string>) => Promise<string>
  close: () => Promise<void>
}

async function createReferenceHost(): Promise<ReferenceHost> {
  const host = await createPluginHost({
    dir: harnessDir,
    prefix: '.hydrate-reference-',
    plugins: [react()],
    config: { server: { watch: { ignored: [`**/${casesDir}/**`] } } },
    symlinks: workspacePackageLinks(['@tanstack/react-start']),
    files: {
      'src/harness/render.server.tsx':
        renderFiles['src/harness/render.server.tsx'],
      'tsconfig.json': reactTsconfig,
    },
  })
  let cases = 0
  return {
    host,
    case: async (files) => {
      const dir = `${casesDir}/r${++cases}`
      await writeCase(host.root, dir, files)
      return dir
    },
    close: () => host.close(),
  }
}

async function writeCase(
  root: string,
  dir: string,
  files: Record<string, string>,
) {
  for (const [file, code] of Object.entries(files)) {
    const absolute = path.join(root, dir, file)
    await mkdir(path.dirname(absolute), { recursive: true })
    await writeFile(absolute, code)
  }
}

/** The Start host and the uncompiled-source reference host of a test file. */
export interface HydrateHost {
  start: StartHost
  reference: () => Promise<ReferenceHost>
  /** Whether the Start host writes cases; an edit host (`startEditHost`) does not. */
  cases: boolean
  close: () => Promise<void>
}

interface PageResult<T> {
  result: T
  errors: Array<string>
}

/** Runs page code (an async function body) in the Start host's page, through a case unless an edit host. */
async function runPage<T>(
  hosts: HydrateHost,
  script: string,
  startCase?: StartCase,
  runOptions: { fresh?: boolean } = {},
): Promise<PageResult<T>> {
  if (startCase || hosts.cases) {
    const runner = startCase ?? (await runnerCase(hosts))
    for (let attempt = 0; ; attempt++) {
      try {
        const run = await runner.client<T>(script, {
          file: 'setup.ts',
          fresh: runOptions.fresh,
        })
        return { result: run.result, errors: run.errors }
      } catch (error) {
        // a reload an earlier failing case caused may still be under way
        if (
          attempt >= 2 ||
          !/Execution context was destroyed/.test(String(error))
        ) {
          throw error
        }
      }
    }
  }
  const run = await hosts.start.run<T>(`(async () => {\n${script}\n})()`, {
    fresh: runOptions.fresh,
  })
  return { result: run.result, errors: run.errors }
}

const hydrateHostOptions = {
  start: startOptions,
  files: { ...renderFiles, 'tsconfig.json': reactTsconfig },
}

/** The Start host (React) of a test file, warmed, and its reference host on first use. */
export async function createHydrateHost(): Promise<HydrateHost> {
  const start = await createStartHost(hydrateHostOptions)
  let reference: Promise<ReferenceHost> | undefined
  const hosts: HydrateHost = {
    start,
    reference: () => (reference ??= createReferenceHost()),
    cases: true,
    close: async () => {
      try {
        await (await reference?.catch(() => undefined))?.close()
      } finally {
        await start.close()
      }
    },
  }
  try {
    await warm(hosts)
  } catch (error) {
    await hosts.close()
    throw error
  }
  return hosts
}

/** Loads the page and the renderers. */
async function warm(hosts: HydrateHost) {
  await runPage(
    hosts,
    `await Promise.all([import('/src/harness/render.client.tsx'), import('/@id/@tanstack/react-start'), import('/@id/@tanstack/react-start/hydration')])`,
  )
  await hosts.start.host.importServer('/src/harness/render.server.tsx')
}

/**
 * A Start host of its own for the current test's dev edits, closed when it
 * finishes. It writes no case; use `editableFiles` and `renderClient` with a
 * `target`.
 */
export async function startEditHost(): Promise<HydrateHost> {
  const start = await closeAtEnd(() => createStartHost(hydrateHostOptions))
  // the page loads its runtime before an edit reloads it
  await start.run('1')
  return {
    start,
    reference: () => {
      throw new Error('an edit host has no reference host')
    },
    cases: false,
    close: () => start.close(),
  }
}

export interface RenderOptions {
  /** What to render, an expression of `m`, `h` and `props` run inside a component (default `h(m.Page, props)`). */
  render?: string
  /** JSON props of the render. */
  props?: Record<string, unknown>
  /** Project modules by relative specifier (`.tsx` unless it has an extension) or case path. */
  files?: Record<string, string>
  /**
   * `setup.ts`, evaluated by each realm before the module; it exports
   * `cleanup`, the names of the globals it defines, which the shared page
   * deletes after the run.
   */
  setup?: string
  /** Statements (with `m`) each realm runs before it renders, e.g. what a route tree does to a route module. */
  beforeRender?: string
  /** The module's file in the case (default `module.tsx`). */
  file?: string
}

export interface ClientOptions extends RenderOptions {
  /** An async function body run once hydrated and gates opened, with `root`, `m`, `settled()`, `openGates()`. */
  script?: string
  /**
   * Which gates the run opens: `'all'` (default), `'none'` (idle and load
   * gates still open themselves), or a page function of a waiting boundary
   * saying whether to open it.
   */
  gates?: 'all' | 'none' | string
}

const caseFileName = (specifier: string) => {
  if (!specifier.startsWith('./')) {
    return specifier
  }
  const relative = specifier.slice(2)
  return /\.[\w]+$/.test(relative) ? relative : `${relative}.tsx`
}

/** The case files of `code` and `options.files`. */
function caseFiles(code: string, options: RenderOptions) {
  const files: Record<string, string> = {
    'setup.ts': options.setup ?? 'export {}\n',
  }
  for (const [specifier, source] of Object.entries(options.files ?? {})) {
    files[caseFileName(specifier)] = source
  }
  files[options.file ?? 'module.tsx'] = code
  return files
}

const renderExpression = (options: RenderOptions) =>
  options.render ?? 'h(m.Page, props)'

/** Renders `m` with the SSR renderer module of a host (in this process). */
async function renderWith(
  renderer: Record<string, any>,
  module: Record<string, any>,
  options: RenderOptions,
) {
  const render = new Function(
    'm',
    'h',
    'props',
    `return (${renderExpression(options)})`,
  ) as (m: unknown, h: unknown, props: unknown) => unknown
  if (options.beforeRender !== undefined) {
    await (
      new Function(
        'm',
        `return (async () => {\n${options.beforeRender}\n})()`,
      ) as (m: unknown) => Promise<unknown>
    )(module)
  }
  const props = options.props ?? {}
  const Root = () => render(module, renderer.h, props)
  return (await renderer.renderToHtml(renderer.h(Root))) as string
}

/**
 * Page code: `normalize(html, { ids })`, `html` reserialized with sorted
 * attributes, merged text and no comments; hydration ids kept, blanked
 * (`false`) or kept on outermost boundaries (`'outer'`).
 */
const normalizeSource = `const normalize = (html, { ids = true } = {}) => {
  const template = document.createElement('template')
  template.innerHTML = html
  const voids = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
  const text = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\u00a0/g, '&nbsp;')
  const attribute = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  const walk = (node) => {
    let out = ''
    let pending = null
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        pending = (pending ?? '') + child.data
        continue
      }
      if (pending !== null) {
        out += text(pending)
        pending = null
      }
      if (child.nodeType !== 1) {
        continue
      }
      // the runtime's display: contents wrapper of a waiting boundary
      if (child.localName === 'div' && child.attributes.length === 1 && child.getAttribute('style')?.replace(/\\s/g, '') === 'display:contents;') {
        out += walk(child)
        continue
      }
      const tag = child.localName
      const attributes = [...child.attributes]
        .filter((attr) => attr.name !== 'data-ts-hydrate-when')
        .map((attr) => [
          attr.name,
          attr.name === 'data-ts-hydrate-id' &&
          (ids === false || (ids === 'outer' && child.parentElement?.closest('[data-ts-hydrate-id]')))
            ? ''
            : attr.value,
        ])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      out += '<' + tag + attributes.map(([name, value]) => ' ' + name + '="' + attribute(value) + '"').join('') + '>'
      if (!voids.has(tag)) {
        out += walk(child.content ?? child) + '</' + tag + '>'
      }
    }
    if (pending !== null) {
      out += text(pending)
    }
    return out
  }
  return walk(template.content)
}`

/** Normalizes HTML strings in the host page (`normalizeSource`). */
async function normalizeInPage(
  hosts: HydrateHost,
  htmls: Array<string>,
  ids: boolean,
): Promise<Array<string>> {
  const run = await runPage<Array<string>>(
    hosts,
    `${normalizeSource}
return ${JSON.stringify(htmls)}.map((html) => normalize(html, { ids: ${ids} }))`,
  )
  return run.result
}

/** The markup with every hydration id blanked. */
export function withoutHydrationIds(html: string) {
  return html.replace(/ data-ts-hydrate-id="[^"]*"/g, ' data-ts-hydrate-id=""')
}

/** A case of the Start host whose page runs the render kit's page code. */
const runners = new WeakMap<HydrateHost, Promise<StartCase>>()
function runnerCase(hosts: HydrateHost) {
  let runner = runners.get(hosts)
  if (!runner) {
    runner = hosts.start.case({ 'setup.ts': 'export {}\n' })
    runners.set(hosts, runner)
  }
  return runner
}

export interface ServerRender {
  /** The normalized markup (hydration ids kept). */
  html: string
  /** The HTML React rendered. */
  raw: string
  /** The case the module was written to. */
  case: StartCase
  /** What the SSR environment serves for the module. */
  code: string
  /** The module the SSR environment evaluated. */
  module?: Record<string, any>
}

/** Renders the uncompiled `code` on the reference host's server; `html` has hydration ids blanked. */
export async function renderSource(
  hosts: HydrateHost,
  code: string,
  options: RenderOptions = {},
): Promise<{ html: string; raw: string }> {
  const reference = await hosts.reference()
  const dir = await reference.case(caseFiles(code, options))
  await reference.host.importServer(`/${dir}/setup.ts`)
  const module = await reference.host.importServer(
    `/${dir}/${options.file ?? 'module.tsx'}`,
  )
  const renderer = await reference.host.importServer(
    '/src/harness/render.server.tsx',
  )
  const raw = await renderWith(renderer, module, options)
  const [html] = await normalizeInPage(hosts, [raw], false)
  return { html: html!, raw }
}

async function serverRender(
  hosts: HydrateHost,
  target: RenderTarget,
  options: RenderOptions,
) {
  const file = options.file ?? 'module.tsx'
  const code = await target.served(file, 'ssr')
  if (target.setup !== false) {
    await target.ssr(target.setup ?? 'setup.ts')
  }
  const module = await target.ssr(file)
  const renderer = await hosts.start.host.importServer(
    '/src/harness/render.server.tsx',
  )
  return { raw: await renderWith(renderer, module, options), code, module }
}

/** Compiles `code` with the Start plugin for SSR and renders it. */
export async function renderServer(
  hosts: HydrateHost,
  code: string,
  options: RenderOptions = {},
): Promise<ServerRender> {
  const startCase = await hosts.start.case(caseFiles(code, options))
  const rendered = await serverRender(hosts, caseTarget(startCase), options)
  const [html] = await normalizeInPage(hosts, [rendered.raw], true)
  return {
    html: html!,
    raw: rendered.raw,
    case: startCase,
    code: rendered.code,
    module: rendered.module,
  }
}

export interface ClientRender {
  case: StartCase
  /** The server render the page hydrated. */
  server: ServerRender
  /** The normalized markup of the container after hydration and the script. */
  html: string
  /** The container's `innerHTML` after hydration and the script. */
  raw: string
  /** `html` with nested boundaries' hydration ids blanked (the client's own); `serverOuter` likewise. */
  outer: string
  serverOuter: string
  /** What React reported through `onRecoverableError` (mismatches). */
  recoverableErrors: Array<string>
  /** Uncaught page errors and React's `console.error` messages about hydration. */
  errors: Array<string>
  /** Every other `console.error` message of the page during the run. */
  warnings: Array<string>
  /** Case files (`./name`, with and without extension) the module's import requested. */
  loaded: Array<string>
  /** What the page requested once hydration started: case files as `./name`, others by path. */
  lazy: Array<string>
  /** `lazy` as the page requested it (paths with their query). */
  lazyUrls: Array<string>
  /** What the module's import requested (paths with their query). */
  importedUrls: Array<string>
  /** The case's own code among `lazyUrls`, wherever the compiler put it (`caseCode`). */
  chunks: Array<string>
  /** What the script returned. */
  result: unknown
}

/** A `console.error` message of React about hydration. */
const hydrationMessage =
  /hydration failed|tree hydrated|didn't match|did not match|while hydrating|hydration mismatch/i

/** Page code: `settled(quiet)` (`settled-source.ts`), `openGates()`. */
const settleSource = `${settledSource}
const nonActivating = (events) => events.filter((name) => !/click|pointerdown|mousedown|mouseup|pointerup|keydown|keyup|contextmenu/.test(name))
const pending = (which = () => true) => [...root.querySelectorAll('[data-ts-hydrate-when]')].filter((marker) => marker.getAttribute('data-ts-hydrate-when') !== 'never').filter(which)
// gates that open on their own or on an event: a media or condition gate may never open
const awaited = (which) => pending(which).filter((marker) => ['idle', 'interaction', 'dynamic', 'visible', 'load'].includes(marker.getAttribute('data-ts-hydrate-when')))
const openGates = async (timeout = 8000, stuck = 1500, which = () => true) => {
  const deadline = performance.now() + timeout
  let unchanged = 0
  let changedAt = performance.now()
  // a gate shut with nothing changing for \`stuck\` ms does not hold the run to the deadline
  for (let round = 0; pending(which).length > 0 && (awaited(which).length > 0 ? performance.now() < deadline && performance.now() - changedAt < stuck : unchanged < 4); round++) {
    const before = root.innerHTML + ':' + performance.getEntriesByType('resource').length
    for (const marker of pending(which)) {
      marker.scrollIntoView()
      const when = marker.getAttribute('data-ts-hydrate-when')
      if (when === 'interaction' || when === 'dynamic') {
        const listed = marker.getAttribute('data-ts-hydrate-interaction-events')
        const events = listed === null ? ['pointerenter', 'focusin', 'pointerdown', 'click'] : listed.split(/\\s+/).filter(Boolean)
        const quiet = nonActivating(events)
        // not bubbling: no handler replays the event
        for (const name of when === 'dynamic' ? ['click'] : quiet.length > 0 ? quiet : events) {
          marker.dispatchEvent(new Event(name, { bubbles: false }))
        }
      }
    }
    await settled()
    unchanged = root.innerHTML + ':' + performance.getEntriesByType('resource').length === before ? unchanged + 1 : 0
    if (unchanged === 0) {
      changedAt = performance.now()
    }
  }
}`

/** Where a module to render lives: a case, or a directory of watched files (`editableFiles`). */
export interface RenderTarget {
  /** Directory relative to the app root. */
  dir: string
  /** The SSR environment's namespace of a file of the directory. */
  ssr: (file: string) => Promise<Record<string, any>>
  /** What the SSR environment serves for a file of the directory. */
  served: (file: string, environment: 'client' | 'ssr') => Promise<string>
  /** The setup module of the directory (default `setup.ts`; `false`: none). */
  setup?: string | false
}

function caseTarget(startCase: StartCase): RenderTarget {
  return {
    dir: startCase.dir,
    ssr: (file) => startCase.ssr(file),
    served: (file, environment) => startCase.served(file, environment),
  }
}

/** A directory of watched app files (`src/edits/e<n>`), written and edited through the watcher. */
export async function editableFiles(
  hosts: HydrateHost,
  code: string,
  options: RenderOptions = {},
) {
  const dir = `src/edits/e${++edits}`
  const write = (files: Record<string, string>) =>
    hosts.start.edit(
      Object.fromEntries(
        Object.entries(files).map(([file, source]) => [
          `${dir}/${file}`,
          source,
        ]),
      ),
    )
  await write(caseFiles(code, options))
  const url = (file: string) => `/${dir}/${file}`
  const target: RenderTarget = {
    dir,
    ssr: (file) => hosts.start.host.importServer(url(file), 'ssr'),
    served: (file, environment) =>
      hosts.start.host.transform(url(file), environment),
  }
  return {
    target,
    /** Writes the module again (through the watcher). */
    edit: (source: string) => write({ [options.file ?? 'module.tsx']: source }),
  }
}
let edits = 0

/**
 * Compiles `code`, renders it on the server, hydrates it in the host's page,
 * opens `options.gates` and runs `script`. With `target`, the module is that
 * case's or directory's.
 */
export async function renderClient(
  hosts: HydrateHost,
  code: string,
  options: ClientOptions & {
    target?: RenderTarget | StartCase
    /** Reload the page first: a fresh document, no module instance kept. */
    freshPage?: boolean
  } = {},
): Promise<ClientRender> {
  const given = options.target
  const startCase: StartCase | undefined =
    given === undefined
      ? await hosts.start.case(caseFiles(code, options))
      : 'client' in given
        ? given
        : undefined
  const target: RenderTarget = startCase
    ? caseTarget(startCase)
    : (given as RenderTarget)
  const rendered = await serverRender(hosts, target, options)
  const file = options.file ?? 'module.tsx'

  const caseUrl = (name: string) => JSON.stringify(`/${target.dir}/${name}`)
  const run = await runPage<{
    raw: string
    serverHtml: string
    html: string
    recoverableErrors: Array<string>
    consoleErrors: Array<string>
    uncaught: Array<string>
    loaded: Array<string>
    importedUrls: Array<string>
    lazy: Array<string>
    lazyUrls: Array<string>
    serverOuter: string
    outer: string
    result: unknown
  }>(
    hosts,
    `performance.setResourceTimingBufferSize(100000)
const caseDir = ${JSON.stringify(`/${target.dir}/`)}
const requested = (from) => performance.getEntriesByType('resource').slice(from).map((entry) => {
  const url = new URL(entry.name)
  return url.origin === location.origin ? decodeURIComponent(url.pathname) + url.search : entry.name
})
const caseNames = (urls) => [...new Set(urls.flatMap((url) => {
  const pathname = url.split('?')[0]
  if (!pathname.startsWith(caseDir)) {
    return [pathname]
  }
  const relative = pathname.slice(caseDir.length)
  return ['./' + relative.replace(/\\.[cm]?[jt]sx?$/, ''), './' + relative]
}))]
const glue = await import('/src/harness/render.client.tsx')
const setup = ${target.setup === false ? '{}' : `await import(${caseUrl(target.setup ?? 'setup.ts')})`}
const beforeImport = performance.getEntriesByType('resource').length
const m = await import(${caseUrl(file)})
const importedUrls = requested(beforeImport)
const loaded = caseNames(importedUrls).filter((name) => name.startsWith('./'))
await (async () => {
${options.beforeRender ?? ''}
})()
const root = document.createElement('div')
document.body.append(root)
${normalizeSource}
${settleSource}
const serverHtml = ${JSON.stringify(rendered.raw)}
root.innerHTML = serverHtml
const recoverableErrors = []
const consoleErrors = []
const consoleError = console.error
console.error = (...args) => {
  consoleErrors.push(args.map((arg) => (arg instanceof Error ? arg.stack ?? arg.message : String(arg))).join(' '))
  consoleError(...args)
}
const uncaught = []
const onError = (event) => uncaught.push(String(event.error && (event.error.stack || event.error.message) || event.message))
const onRejection = (event) => uncaught.push(String(event.reason && (event.reason.stack || event.reason.message) || event.reason))
window.addEventListener('error', onError)
window.addEventListener('unhandledrejection', onRejection)
let reactRoot
try {
  const h = glue.h
  const props = ${JSON.stringify(options.props ?? {})}
  const Root = () => (${renderExpression(options)})
  const beforeHydration = performance.getEntriesByType('resource').length
  reactRoot = glue.hydrateRoot(root, h(Root), {
    onRecoverableError: (error) => {
      recoverableErrors.push(error instanceof Error ? error.message : String(error))
    },
  })
  await settled()
  ${
    options.gates === 'none'
      ? ''
      : options.gates === undefined || options.gates === 'all'
        ? 'await openGates()'
        : `await openGates(undefined, undefined, ${options.gates})`
  }
  const result = await (async () => {
${options.script ?? 'return null'}
  })()
  ${options.script ? 'await settled()' : ''}
  const lazyUrls = requested(beforeHydration)
  return {
    raw: root.innerHTML,
    serverHtml: normalize(serverHtml),
    html: normalize(root.innerHTML),
    serverOuter: normalize(serverHtml, { ids: 'outer' }),
    outer: normalize(root.innerHTML, { ids: 'outer' }),
    recoverableErrors,
    consoleErrors,
    uncaught,
    loaded,
    importedUrls,
    lazy: caseNames(lazyUrls),
    lazyUrls,
    result: result === undefined ? null : result,
  }
} finally {
  console.error = consoleError
  window.removeEventListener('error', onError)
  window.removeEventListener('unhandledrejection', onRejection)
  reactRoot?.unmount()
  root.remove()
  for (const name of setup.cleanup ?? []) {
    delete globalThis[name]
  }
}`,
    startCase,
    { fresh: options.freshPage },
  )
  const chunks = await caseCode(hosts, target.dir, file, run.result.lazyUrls)
  const caseForResult = startCase ?? (target as unknown as StartCase)
  return {
    case: caseForResult,
    server: {
      html: run.result.serverHtml,
      raw: rendered.raw,
      case: caseForResult,
      code: rendered.code,
    },
    html: run.result.html,
    outer: run.result.outer,
    serverOuter: run.result.serverOuter,
    raw: run.result.raw,
    recoverableErrors: run.result.recoverableErrors,
    errors: [
      ...run.result.uncaught,
      ...run.result.consoleErrors.filter((message) =>
        hydrationMessage.test(message),
      ),
    ],
    warnings: run.result.consoleErrors.filter(
      (message) => !hydrationMessage.test(message),
    ),
    loaded: run.result.loaded,
    importedUrls: run.result.importedUrls,
    lazy: run.result.lazy,
    lazyUrls: run.result.lazyUrls,
    chunks,
    result: run.result.result,
  }
}

/**
 * The URLs among `urls` whose served code is the case's own, under any id:
 * its source map names a file of `dir`, or (served with an empty map, e.g. a
 * text-only split child) the case module's graph reaches it through case
 * modules only. A module the dev server fails to serve is not case code.
 */
export async function caseCode(
  hosts: HydrateHost,
  dir: string,
  file: string,
  urls: Array<string>,
): Promise<Array<string>> {
  const caseDir = `${normalizePath(path.join(hosts.start.root, dir))}/`
  const servedUrls = new Map<
    string,
    { mapped: boolean; empty: boolean } | undefined
  >()
  for (const url of urls) {
    if (!url.startsWith('/')) {
      continue
    }
    const served = await servedWithMap(hosts, url).catch(() => undefined)
    const sources = (served?.map?.sources ?? []).filter(
      (source): source is string => source !== null,
    )
    servedUrls.set(
      url,
      served && {
        mapped: sources.some((source) =>
          normalizePath(source).startsWith(caseDir),
        ),
        empty: sources.length === 0,
      },
    )
  }
  const mapped = new Set(
    [...servedUrls]
      .filter(([, served]) => served?.mapped)
      .map(([url]) => comparableUrl(url)),
  )
  const reached = caseGraph(hosts, `/${dir}/${file}`, caseDir, mapped)
  return [...servedUrls]
    .filter(
      ([url, served]) =>
        served !== undefined &&
        (served.mapped || (served.empty && reached.has(comparableUrl(url)))),
    )
    .map(([url]) => url)
}

/** A module URL without Vite's `t` (HMR timestamp) parameter. */
function comparableUrl(url: string) {
  const parsed = new URL(url, 'http://page.invalid')
  parsed.searchParams.delete('t')
  const query = parsed.searchParams.toString()
  return decodeURIComponent(parsed.pathname) + (query ? `?${query}` : '')
}

/**
 * The app and virtual modules the client graph reaches from `url` through
 * case modules only (of `caseDir`, or in `mapped`).
 */
function caseGraph(
  hosts: HydrateHost,
  url: string,
  caseDir: string,
  mapped: Set<string>,
): Set<string> {
  const graph = hosts.start.host.dev.vite.environments.client.moduleGraph
  const root = `${normalizePath(hosts.start.root)}/`
  const start = [
    ...(graph.getModulesByFile(
      normalizePath(path.join(hosts.start.root, url)),
    ) ?? []),
  ].filter((node) => node.url === url)
  const isCaseModule = (node: (typeof start)[number]) =>
    (node.file !== null && node.file.startsWith(caseDir)) ||
    mapped.has(comparableUrl(node.url))
  const reached = new Set<string>()
  const seen = new Set<unknown>(start)
  const queue = start.flatMap((node) => [...node.importedModules])
  while (queue.length > 0) {
    const node = queue.shift()!
    if (seen.has(node)) {
      continue
    }
    seen.add(node)
    const appFile =
      node.file !== null &&
      node.file.startsWith(root) &&
      !/[\\/]node_modules[\\/]/.test(node.file)
    if (!appFile && !(node.id?.startsWith('\0') ?? false)) {
      continue
    }
    reached.add(comparableUrl(node.url))
    if (isCaseModule(node)) {
      queue.push(...node.importedModules)
    }
  }
  return reached
}

/** The code and source map (sources absolute) the client environment serves for a URL. */
export async function servedWithMap(hosts: HydrateHost, url: string) {
  const result =
    await hosts.start.host.dev.vite.environments.client.transformRequest(url)
  if (!result) {
    throw new Error(`the client environment serves nothing for ${url}`)
  }
  const map = result.map as { sources?: Array<string | null> } | null
  if (map?.sources) {
    const file = hosts.start.host.file(url.split('?')[0]!.slice(1))
    map.sources = map.sources.map((source) =>
      source === null ? source : path.resolve(path.dirname(file), source),
    )
  }
  return { code: result.code, map }
}

/** What the client serves for each module the page requested once hydration started, by URL. */
export async function lazyCode(hosts: HydrateHost, client: ClientRender) {
  const code: Record<string, string> = {}
  for (const url of client.lazyUrls) {
    if (url.startsWith('/') && !url.startsWith('/node_modules/')) {
      code[url] = await hosts.start.host.transform(url, 'client')
    }
  }
  return code
}

/** The page hydrated without a mismatch or an error. */
export function expectHydratedCleanly(client: ClientRender) {
  expect(client.recoverableErrors, 'recoverable hydration errors').toEqual([])
  expect(client.errors, 'page errors while hydrating').toEqual([])
}

/** The page loaded the case's own code on demand once hydration started. */
export function expectRenderedThroughChunks(
  client: Pick<ClientRender, 'chunks'>,
) {
  expect(
    client.chunks,
    'the case code the page requested once it hydrated',
  ).not.toEqual([])
}

/**
 * The client hydrates cleanly, shows the server's markup once every gate
 * opened (`outer`), and loaded code on demand unless `split: false`.
 */
export async function expectClientRendersLikeServer(
  hosts: HydrateHost,
  code: string,
  options: ClientOptions & { split?: boolean } = {},
) {
  const client = await renderClient(hosts, code, options)
  expectHydratedCleanly(client)
  expect(client.outer, 'the hydrated page').toBe(client.serverOuter)
  if (options.split !== false) {
    expectRenderedThroughChunks(client)
  }
  return { server: client.server, client }
}

/** `expectClientRendersLikeServer`, and the server's markup is the uncompiled source's. */
export async function expectRendersLikeSource(
  hosts: HydrateHost,
  code: string,
  options: ClientOptions & { split?: boolean } = {},
) {
  const source = await renderSource(hosts, code, options)
  const rendered = await expectClientRendersLikeServer(hosts, code, options)
  expect(withoutHydrationIds(rendered.server.html), 'the server markup').toBe(
    source.html,
  )
  return { source, ...rendered }
}

/** What mounting a Solid case in the page gave (`SolidHost.mount`). */
export interface SolidMount {
  case: StartCase
  /** The normalized markup of the container once every gate opened. */
  html: string
  /** `console.error` output and uncaught errors of the page during the run. */
  errors: Array<string>
  /** What the page requested once the mount started (paths with query). */
  lazy: Array<string>
  /** `StartCase.loads()` of the module (client graph, static and dynamic). */
  loads: Array<string>
  /** `StartCase.serverLoads()` of the module. */
  serverLoads: Array<string>
}

/** A Solid Start host (`vite-plugin-solid`) whose page mounts a module. */
export interface SolidHost {
  start: StartHost
  close: () => Promise<void>
  /** Writes a case, checks client and SSR serve it, mounts `<Page />`, opens every gate and settles. */
  mount: (code: string, files?: Record<string, string>) => Promise<SolidMount>
}

/** The Solid Start host of a test file (its `beforeAll` returns `close`). */
export async function createSolidHost(): Promise<SolidHost> {
  const start = await createStartHost({
    framework: 'solid',
    start: startOptions,
    files: {
      'tsconfig.json': appTsconfig({
        jsx: 'preserve',
        jsxImportSource: 'solid-js',
      }),
      'src/harness/solid.client.tsx': `export { createComponent, render } from 'solid-js/web'
`,
    },
  })
  return {
    start,
    close: () => start.close(),
    mount: async (code, files = {}) => {
      const startCase = await start.case({
        'setup.ts': 'export {}\n',
        ...Object.fromEntries(
          Object.entries(files).map(([name, source]) => [
            caseFileName(name),
            source,
          ]),
        ),
        'module.tsx': code,
      })
      await startCase.served('module.tsx', 'client')
      await startCase.served('module.tsx', 'ssr')
      await startCase.ssr()
      const run = await startCase.client<{
        html: string
        lazy: Array<string>
      }>(
        `performance.setResourceTimingBufferSize(100000)
const glue = await import('/src/harness/solid.client.tsx')
const m = await load('module.tsx')
const root = document.createElement('div')
document.body.append(root)
${normalizeSource}
${settleSource}
const before = performance.getEntriesByType('resource').length
const dispose = glue.render(() => glue.createComponent(m.Page, {}), root)
try {
await settled()
await openGates()
return {
  html: normalize(root.innerHTML),
  lazy: performance.getEntriesByType('resource').slice(before).map((entry) => {
    const url = new URL(entry.name)
    return url.origin === location.origin ? decodeURIComponent(url.pathname) + url.search : entry.name
  }),
}
} finally {
dispose()
root.remove()
}`,
        { file: 'setup.ts' },
      )
      return {
        case: startCase,
        html: run.result.html,
        errors: run.errors,
        lazy: run.result.lazy,
        loads: await startCase.loads(),
        serverLoads: await startCase.serverLoads(),
      }
    },
  }
}
