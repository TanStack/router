import path from 'node:path'
import {
  identify,
  langFromId,
  parseModule,
} from '@tanstack/router-utils/compiler'
import { Locator } from './locate'
import { literalNaming, relativeSpecifier } from './literal-naming'
import { importerInScope, ownFileRule } from './rules'
import { relativizePath } from './utils'
import type { ImportProtectionConfig } from './config'
import type { CodeFrame, OriginalLocation } from './locate'
import type { SourceReader, Trace } from './graph-trace'
import type { EdgeViolation, ReportedInfo } from './violations'
import type { CompileStartFrameworkOptions } from '../types'

export interface TraceStep {
  file: string
  specifier?: string
  line?: number
  column?: number
}

export interface Loc {
  file?: string
  line: number
  column: number
}

export interface ViolationInfo {
  env: string
  envType: 'client' | 'server'
  type: 'specifier' | 'file' | 'marker'
  behavior: 'error' | 'mock'
  pattern?: string | RegExp
  specifier: string
  importer: string
  importerLoc?: Loc
  resolved?: string
  trace: Array<TraceStep>
  /** Vitest-style code snippet showing the offending usage in the leaf module. */
  snippet?: {
    lines: Array<string>
    highlightLine: number
    location: string
  }
}

/**
 * What `allowImport` receives. It runs while the build still loads modules:
 * no `trace` (the graph is not finished) and no `snippet` (source rendered for
 * a report). `importerLoc` is absent for an importer a persistent cache
 * restored whose record is not read yet.
 */
export type AllowImportInfo = Omit<ViolationInfo, 'trace' | 'snippet'>

/**
 * Suggestion strings for server-only code leaking into client environments.
 * Used by both `formatViolation` (terminal) and runtime mock modules (browser).
 */
export const CLIENT_ENV_SUGGESTIONS = [
  'Use createServerFn().handler(() => ...) to keep the logic on the server and call it from the client via an RPC bridge',
  'Use createServerOnlyFn(() => ...) to mark it as server-only (it will throw if accidentally called from the client)',
  'Use createIsomorphicFn().client(() => ...).server(() => ...) to provide separate client and server implementations',
  'Split the file: move the code that uses this import into a .server.ts module, and import that module only from server code (server functions, server routes, middleware .server())',
] as const

/** Client-only code on the server, used as a function (not rendered as a component). */
const SERVER_FN_SUGGESTIONS = [
  'If it runs only in the browser (an effect, an event handler), wrap it in createClientOnlyFn(() => ...): it throws if called on the server, including while rendering on the server',
  'Use createIsomorphicFn().client(() => ...).server(() => ...) to provide separate client and server implementations',
  'Split the file: move the code that uses this import into a .client.ts module, and import that module only from client code',
] as const

/** A module that is its own violation, reached by an import the compiler does not read. */
export const PATTERN_IMPORT_SUGGESTION =
  "Exclude it from the pattern import that matches it (for import.meta.glob, a negative pattern: '!' and the file's path relative to the importer), or move the file out of the directory the pattern reads. For a require() of it, or an import another plugin added (an auto-import), import what you need yourself with a static import, where import protection checks it"

const quoted = (s: string) =>
  `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

/** The router package a framework's `<ClientOnly>` comes from. */
const routerPackage = (framework: CompileStartFrameworkOptions) =>
  `@tanstack/${framework}-router`

/** The `<ClientOnly>` suggestion for an import that may be a component (not known from its use). */
const clientOnlySuggestion = (framework: CompileStartFrameworkOptions) =>
  `If it is a component, render it inside <ClientOnly fallback={...}>...</ClientOnly> (from ${routerPackage(framework)}): the server renders the fallback, the browser the component after hydration`

/**
 * A component a Vue template renders: `<ClientOnly>` in a template keeps the
 * import on the server, so the component is loaded in the browser only too
 * (`createClientOnlyFn` around its `import()`, which the server never calls
 * inside `<ClientOnly>`). The `import()` gives the module, and
 * `defineAsyncComponent` takes its default export: a named one (`imported`)
 * is picked with `.then()`; null: the export is not known.
 */
const vueComponentSuggestion = (
  name: string,
  specifier: string,
  imported: string | null,
) => {
  const pick =
    imported === null || imported === 'default'
      ? ''
      : `.then((m) => m${/^[A-Za-z_$][\w$]*$/.test(imported) ? `.${imported}` : `[${quoted(imported)}]`})`
  return `If it is a component of the template, load it in the browser only and render it inside <ClientOnly>: const ${name} = defineAsyncComponent(createClientOnlyFn(() => import(${quoted(specifier)})${pick})) in the script (defineAsyncComponent from vue, createClientOnlyFn from @tanstack/vue-start${imported === null ? '; for a named export, add .then((m) => m.Name) to the import()' : ''}), and <ClientOnly><${name} /></ClientOnly> in the template (from @tanstack/vue-router)`
}

/** Where the mock runtime puts the denied import's specifier (`serverEnvSuggestions`). */
export const SPECIFIER_SLOT = '__SPECIFIER__'

/**
 * Suggestion strings for client-only code leaking into server environments,
 * when how the import is used is not known (the mock runtime, a Vue
 * template): a component is rendered inside `<ClientOnly>`, a function
 * wrapped in `createClientOnlyFn`.
 */
export function serverEnvSuggestions(
  framework: CompileStartFrameworkOptions,
): Array<string> {
  return [
    clientOnlySuggestion(framework),
    ...(framework === 'vue'
      ? [vueComponentSuggestion('Component', SPECIFIER_SLOT, null)]
      : []),
    ...SERVER_FN_SUGGESTIONS,
  ]
}

/** What formatting a report reads besides the violation: the configuration, raw sources (markers, an importer's literals), the framework. */
export interface ReportContext {
  config: ImportProtectionConfig
  readSource: SourceReader
  framework: CompileStartFrameworkOptions
  /** The app renders React Server Components: a `'use client'` module a server component imports renders in SSR too. */
  rsc: boolean
}

/**
 * What `find` finds in the raw text of `file` (an offset and a value),
 * located: the 1-based position of the offset and its code frame.
 */
function locateIn<T>(
  readSource: SourceReader,
  file: string,
  find: (text: string) => { offset: number; value: T } | null,
): { loc: OriginalLocation | null; frame: CodeFrame | null; value: T } | null {
  const text = readSource(file)
  const found = text === null ? null : find(text)
  if (text === null || found === null) {
    return null
  }
  const locator = new Locator(text, file, () => null)
  const loc = locator.at(found.offset)
  return { loc, frame: loc && locator.frame(loc), value: found.value }
}

/** The static records of a marker import (`markerOf`): an import declaration or a re-export, not an `import()` or `require()`. */
const STATIC_IMPORT_KINDS = new Set(['named', 'namespace', 'sideEffect'])

/**
 * The marker import that restricts `file` (the kind a violation in
 * `envType` is denied by), located at its specifier: the first import or
 * re-export declaration of the file's parsed module naming it (a report's
 * rare path; a file that is no JavaScript or does not parse: no position).
 */
function markerOf(
  ctx: ReportContext,
  file: string,
  envType: 'client' | 'server',
): MarkerSite | null {
  const kind = envType === 'client' ? 'server-only' : 'client-only'
  const specifiers = Object.entries(ctx.config.markerSpecifiers)
    .filter(([, k]) => k === kind)
    .map(([s]) => s)
  const site = locateIn(ctx.readSource, file, (text) => {
    const lang = langFromId(file)
    const parsed =
      lang && parseModule(text, { lang, sourceType: 'module', path: file })
    if (!parsed || !parsed.ok) {
      return null
    }
    let best: { offset: number; value: string } | null = null
    const records = [
      ...parsed.file.imports.filter((r) => STATIC_IMPORT_KINDS.has(r.kind)),
      ...parsed.file.exports,
    ]
    for (const record of records) {
      const s = record.specifier
      if (s === null || record.typeOnly || !specifiers.includes(s)) {
        continue
      }
      // (a named import's record is its specifier: the declaration holds the literal)
      const node = /^Import.*Specifier$/.test(record.node.type)
        ? parsed.file.parentOf(record.node)!
        : record.node
      const offset =
        'source' in node && node.source ? node.source.start : node.start
      if (best === null || offset < best.offset) {
        best = { offset, value: s }
      }
    }
    return best
  })
  return site && { specifier: site.value, loc: site.loc }
}

/** A marker import (`markerOf`): its specifier, and where it is. */
interface MarkerSite {
  specifier: string
  loc: OriginalLocation | null
}

/** The marked module of a marker violation: the import's target, or the module whose own marker import it is (an entry's). */
function markedOf(v: EdgeViolation, info: ViolationInfo): string {
  return v.ownMarker ? info.importer : (info.resolved ?? info.importer)
}

function deniedBy(
  v: EdgeViolation,
  info: ViolationInfo,
  marker: MarkerSite | null,
  root: string,
): string {
  if (info.type !== 'marker') {
    return `  Denied by ${info.type} pattern: ${String(info.pattern)}`
  }
  const marked = relativizePath(markedOf(v, info), root)
  const restricted = info.envType === 'client' ? 'the server' : 'the client'
  return marker
    ? `  Denied by marker: ${marked}${marker.loc ? `:${marker.loc.line}:${marker.loc.column}` : ''} imports "${marker.specifier}", which restricts it to ${restricted}`
    : `  Denied by marker: ${marked} is restricted to ${restricted}`
}

/** The importer of a module that is its own violation (`formatViolation`). */
interface SelfSite {
  importer: string
  /**
   * How it reached the file: an import its source has (a literal names the
   * file), of a file whose marker denies it to every importer (`imported`); from an
   * importer import protection does not check (`unchecked`); or by an import
   * the compiler does not read (a pattern import, a `require()`, an import
   * another plugin added: `unread`).
   */
  cause: 'imported' | 'unchecked' | 'unread'
  loc: OriginalLocation | null
  frame: CodeFrame | null
}

/**
 * The importer of a module that is its own violation: the step before the
 * module in its trace.
 */
function selfSiteOf(
  v: EdgeViolation,
  info: ViolationInfo,
  trace: Trace,
  ctx: ReportContext,
): SelfSite | null {
  const denied = info.resolved ?? info.importer
  // (a marked file's importer is the module that imports it, a package's
  // too; a file name's, the last app file before it)
  const byMarker = v.rule.type === 'marker'
  let at = trace.steps.length - 1
  while (
    at >= 0 &&
    (identify(trace.steps[at]!.file).path === denied ||
      (!byMarker && !isAppFile(trace.steps[at]!.file, ctx.config.root)))
  ) {
    at--
  }
  const before = trace.steps[at]
  if (!v.self || !before) {
    return null
  }
  // (a virtual or a package's module between them imports the file)
  const direct = identify(trace.steps[at + 1]?.file ?? '').path === denied
  const importer = identify(before.file).path
  const named =
    byMarker && direct
      ? locateIn(ctx.readSource, importer, (text) => {
          const literal = literalNaming(text, importer, denied)
          return literal && { offset: literal.offset, value: literal }
        })
      : null
  const inScope = importerInScope(ctx.config, importer)
  // (a checked importer's import of it that no literal names is one the
  // compiler does not read: a pattern import, another plugin's)
  const cause =
    byMarker && direct && (named !== null || !inScope)
      ? 'imported'
      : inScope
        ? 'unread'
        : 'unchecked'
  return {
    importer,
    cause,
    loc: named?.loc ?? null,
    frame: named?.frame ?? null,
  }
}

/** The fix of a module that is its own violation. */
function selfSuggestions(
  site: SelfSite | null,
  mode: 'dev' | 'build',
  envType: 'client' | 'server',
  root: string,
): Array<string> {
  if (site?.cause === 'unchecked') {
    return [
      `If ${relativizePath(site.importer, root)} should be checked, move it inside srcDirectory/include (or out of exclude/ignoreImporters)`,
      `If it needs the real module, import the file statically from a module that exclude/ignoreImporters exempts inside the scope: the file then ships to the ${envType}`,
    ]
  }
  // (a plain import of a marked file, from a module the compiler does not compile)
  if (site?.cause === 'imported') {
    return /[\\/]node_modules[\\/]/.test(site.importer)
      ? [
          `${relativizePath(site.importer, root)} is a module of a package: import an entry of the package the ${envType} may load`,
        ]
      : envType === 'client'
        ? [...CLIENT_ENV_SUGGESTIONS]
        : [...SERVER_FN_SUGGESTIONS]
  }
  return [
    PATTERN_IMPORT_SUGGESTION,
    ...(mode === 'dev'
      ? [
          'If nothing imports it (a server.warmup glob requested it), the environment gets its mock and nothing of the file ships',
        ]
      : []),
  ]
}

/** The fixes of a `'use client'` component an RSC app's server environment denies (`EdgeViolation.useClient`). */
function clientComponentSuggestions(
  info: ViolationInfo,
  ctx: ReportContext,
  marker: MarkerSite | null,
): Array<string> {
  const { root } = ctx.config
  const denied = identify(info.resolved ?? info.importer).path
  const rel = relativizePath(denied, root)
  const renamed = path.posix.join(
    path.posix.dirname(denied),
    path.posix.basename(denied).replace('.client.', '.'),
  )
  const allow =
    info.type === 'marker'
      ? marker
        ? `remove its import of "${marker.specifier}"`
        : 'remove its client-only marker'
      : renamed !== denied &&
          ownFileRule(ctx.config, info.envType, renamed) === null
        ? `rename ${rel} to ${relativizePath(renamed, root)} (and the imports of it)`
        : `rename ${rel} so that ${String(info.pattern)} does not match it`
  return [
    `A 'use client' component also renders on the server, for the page's HTML: if it can render there, ${allow}`,
    `If it must render in the browser only, render it inside <ClientOnly fallback={...}> (ClientOnly from ${routerPackage(ctx.framework)}) in another 'use client' component, and render that component from the server component: a <ClientOnly> written in a server component does not keep it out of the server render`,
  ]
}

/** The fix of client-only code a server renders as a component (`EdgeViolation.rendered`). */
function renderedSuggestion(
  v: EdgeViolation,
  ctx: ReportContext,
): Array<string> {
  const r = v.rendered!
  const where = r.at
    ? ` (${relativizePath(r.at.file, ctx.config.root)}:${r.at.line}:${r.at.column})`
    : ''
  const from = `ClientOnly from ${routerPackage(ctx.framework)}`
  if (r.via === 'jsx') {
    return [
      `<${r.name}> renders it on the server${where}: render it inside <ClientOnly fallback={...}><${r.name} /></ClientOnly> (${from}), so the server renders the fallback and the browser the component after hydration`,
    ]
  }
  // (a value that is no component's tag: bound to a capitalised name first)
  const bind = r.alias
    ? `const ${r.alias} = ${r.name} after the imports, and `
    : ''
  return [
    `The route option ${r.key}: ${r.name} renders it on the server${where}: write ${bind}${r.key}: (props) => <ClientOnly fallback={...}><${r.alias ?? r.name} {...props} /></ClientOnly> (${from}), so the server renders the fallback and the browser the component after hydration`,
  ]
}

function suggestionsOf(
  v: EdgeViolation,
  info: ViolationInfo,
  ctx: ReportContext,
  site: SelfSite | null,
  marker: MarkerSite | null,
): Array<string> {
  // (a denied `'use client'` module in an RSC app's server environment, a
  // component SSR renders: `useClient` is the planner's read of the parsed
  // prologue, on that environment only)
  if (v.useClient === true) {
    return clientComponentSuggestions(info, ctx, marker)
  }
  // (a package's module imports a marked file: the app cannot edit it)
  if (
    site?.cause === 'imported' &&
    v.rule.type === 'marker' &&
    /[\\/]node_modules[\\/]/.test(site.importer)
  ) {
    const where = relativizePath(site.importer, ctx.config.root)
    return [
      `${where} is a module of a package: import an entry of the package the ${info.envType} may load, or keep your use of it inside ${info.envType === 'client' ? 'createServerFn().handler() or createServerOnlyFn()' : 'createClientOnlyFn() or <ClientOnly>'}`,
      `To take the file as it is: list ${where} in ignoreImporters (the compiler then reads its import of the file)`,
    ]
  }
  // (the import of a file the compiler reads the marker of only when it
  // compiles it: a plain import's fixes, its use unknown; a Vue SFC's
  // template keeps its components imported inside <ClientOnly>)
  if (site?.cause === 'imported') {
    const specifier = relativeSpecifier(
      site.importer,
      identify(info.resolved ?? info.importer).path,
    )
    return info.envType === 'client'
      ? [...CLIENT_ENV_SUGGESTIONS]
      : site.importer.endsWith('.vue')
        ? [
            vueComponentSuggestion('Component', specifier, null),
            ...SERVER_FN_SUGGESTIONS,
          ]
        : serverEnvSuggestions(ctx.framework).map((s) =>
            // (a function: a `$` of the specifier is no replacement pattern)
            s.replace(quoted(SPECIFIER_SLOT), () => quoted(specifier)),
          )
  }
  if (v.self) {
    return selfSuggestions(site, ctx.config.mode, info.envType, ctx.config.root)
  }
  const barrel = v.reexport
    ? [
        `This module re-exports it (export ... from): split the barrel, so ${info.envType} code imports a module without this re-export (see "Mixed Barrels" in the import protection guide)${ctx.config.mode === 'dev' ? '. A build leaves the re-export out while nothing uses it; the dev server serves the whole module' : ''}`,
      ]
    : []
  if (v.reexport && ctx.config.mode === 'dev') {
    return barrel
  }
  if (info.envType === 'client') {
    return [...barrel, ...CLIENT_ENV_SUGGESTIONS]
  }
  if (v.rendered) {
    return [...barrel, ...renderedSuggestion(v, ctx)]
  }
  // a Vue template's components are no JSX of the script: how it is used is unknown
  return v.binding !== undefined
    ? [
        ...barrel,
        vueComponentSuggestion(
          v.binding.name,
          info.specifier,
          v.binding.imported,
        ),
        ...SERVER_FN_SUGGESTIONS,
      ]
    : [...barrel, ...SERVER_FN_SUGGESTIONS]
}

/** Whether a trace step's file is the app's own: under `root`, not in a package's directory there. */
function isAppFile(file: string, root: string): boolean {
  const prefix = root.endsWith('/') ? root : `${root}/`
  return (
    file.startsWith(prefix) &&
    !`/${file.slice(prefix.length)}`.includes('/node_modules/')
  )
}

/**
 * The steps a report prints: from the first file of the app (the framework's
 * own entry modules left out; none when no step is the app's, as for a
 * Vite RSC client-reference group: the lines above name the importer), each
 * file once in a row (a route module and its split module), cut at
 * `maxTraceDepth` on the entry side. The first app module reached from an
 * entry is where the app's code starts: its entry.
 */
function printedSteps(
  trace: Trace,
  root: string,
  maxDepth: number,
): { steps: Array<TraceStep>; first: number; entry: boolean } {
  const start = trace.steps.findIndex((s) => isAppFile(s.file, root))
  const steps = (start === -1 ? [] : trace.steps.slice(start)).filter(
    (s, i, all) => all[i + 1]?.file !== s.file,
  )
  const keep = Math.max(1, maxDepth + 1)
  const cut = Math.max(0, steps.length - keep)
  return {
    steps: steps.slice(cut),
    first: cut + 1,
    entry: trace.fromEntry && cut === 0,
  }
}

export function formatViolation(
  v: EdgeViolation,
  info: ReportedInfo,
  ctx: ReportContext,
): string {
  const { root } = ctx.config
  const rel = (p: string) => relativizePath(p, root)
  const at = (file: string, loc: { line: number; column: number } | null) =>
    loc ? `${rel(file)}:${loc.line}:${loc.column}` : rel(file)
  const trace = info.freezeTrace()
  const site = selfSiteOf(v, info, trace, ctx)
  const marker =
    info.type === 'marker'
      ? markerOf(ctx, identify(markedOf(v, info)).path, info.envType)
      : null

  const lines: Array<string> = []
  lines.push(``)
  lines.push(
    `[import-protection] Import ${info.behavior === 'mock' ? 'mocked' : 'denied'} in ${info.envType} environment`,
  )
  lines.push(``)
  lines.push(deniedBy(v, info, marker, root))

  if (v.self) {
    lines.push(`  Denied file: ${rel(info.resolved ?? info.importer)}`)
    const unread =
      'a pattern import (import.meta.glob, an import() with a variable path, import.meta.webpackContext), a require(), or an import another plugin added'
    lines.push(
      site?.cause === 'unchecked'
        ? `  Imported by: ${rel(site.importer)}, which import protection does not check (outside srcDirectory/include, or exempt by exclude/ignoreImporters)`
        : site?.cause === 'imported'
          ? `  Imported by: ${at(site.importer, site.loc)}`
          : site
            ? `  Imported by: ${rel(site.importer)}, through an import the compiler does not read: ${unread}`
            : `  Loaded by an import the compiler does not read: ${unread}, or a request of the file itself (a server.warmup glob)`,
    )
  } else {
    const loc = info.importerLoc
    lines.push(
      `  Importer: ${loc ? at(loc.file ?? info.importer, loc) : rel(info.importer)}`,
    )
    lines.push(`  Import: "${rel(info.specifier)}"`)
    if (info.resolved) {
      lines.push(`  Resolved: ${rel(info.resolved)}`)
    }
  }

  const printed = printedSteps(trace, root, ctx.config.maxTraceDepth)
  // a lone step is the importer the lines above name: the graph knew nothing more
  if (printed.steps.length > 1) {
    lines.push(``)
    lines.push(`  Trace:`)
    if (printed.first > 1) {
      lines.push(
        `    ... ${printed.first - 1} earlier step${printed.first > 2 ? 's' : ''} (raise importProtection.maxTraceDepth to see them)`,
      )
    }
    printed.steps.forEach((step, i) => {
      const last = i === printed.steps.length - 1
      let loc =
        step.line != null ? { line: step.line, column: step.column ?? 1 } : null
      let spec = step.specifier ? ` (import "${step.specifier}")` : ''
      const file = identify(step.file).path
      if (site && file === site.importer && !last) {
        // the importer the lines above name: no specifier of it is read
        loc = site.loc
        spec = ''
      } else if (v.self && last) {
        spec = ''
      }
      const tag = i === 0 && printed.entry ? ' (entry)' : ''
      lines.push(`    ${printed.first + i}. ${at(step.file, loc)}${tag}${spec}`)
    })
  }

  const frame = info.snippet ?? site?.frame ?? null
  if (frame) {
    lines.push(``)
    lines.push(`  Code:`)
    for (const snippetLine of frame.lines) {
      lines.push(snippetLine)
    }
    lines.push(``)
    lines.push(`  ${rel(frame.location)}`)
  }

  lines.push(``)
  lines.push(`  Suggestions:`)
  for (const s of suggestionsOf(v, info, ctx, site, marker)) {
    lines.push(`    - ${s}`)
  }
  lines.push(``)
  return lines.join('\n')
}
