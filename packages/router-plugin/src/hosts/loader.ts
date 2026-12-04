/**
 * The webpack-family loader of the router compiler: runs
 * for every JavaScript module (raw: what is no route goes on as its bytes)
 * and compiles every id of a route module (env and derived `NormalModule`s
 * hit the same plan), composes its map with the input map (an earlier
 * loader's map is not lost) and names the absolute path as the map source,
 * whose text is in the map or, with a recorder that takes it, in the
 * emitted maps (`emittedMapTexts`). The static loader file
 * (`loader/index.cjs`) finds this implementation on the compiler.
 */
import {
  composeLoaderMap,
  loaderText,
  locatedDiagnostic,
  webpackResourceId,
} from '@tanstack/router-utils/compiler'
import type { RouterCompiler } from './session'
import type {
  LocatedDiagnostic,
  LocatedDiagnosticsOptions,
  PlanReads,
  RecordMapText,
} from '@tanstack/router-utils/compiler'

/** What the loader uses of the webpack / Rspack loader context. */
export interface LoaderContextLike {
  resource: string
  resourcePath: string
  sourceMap?: boolean
  addDependency: (file: string) => void
  emitWarning: (error: Error) => void
  emitError: (error: Error) => void
  _module?: { buildInfo?: Record<string, unknown>; type?: string }
}

export interface LoaderResult {
  code: string | Uint8Array
  map: unknown
}

/** `source`: the module's bytes (the loader is raw). */
export type LoaderImpl = (
  ctx: LoaderContextLike,
  source: Uint8Array,
  inputMap: unknown,
) => Promise<LoaderResult>

/** The property of a compiler holding the loader implementations by instance key. */
export const LOADER_REGISTRY = '__tanstackRouterCompilers'

/**
 * The prefix of the `buildInfo` field holding a route module's record (its
 * plan's read list, as JSON), which the host's restore asks again
 * (`ModuleRecords`). Each instance's loader runs on every module: the field
 * is the instance's own (`LoaderRecords.field`).
 */
export const RECORD_BUILD_INFO_FIELD = 'tanstack.router.record'

/**
 * The record of a module whose compile read nothing (no plan): the instance's
 * loader ran on it. A restored module the rule covers without the
 * instance's record was built by another configuration (`ModuleRecords`).
 */
export const NO_READS_RECORD = ''

/**
 * What the loader tells its host of each compilation, in a compiler that
 * checks its records (a watching one, or one whose cache outlives the
 * process): what each module's compile read (`set`: a route module's plan's
 * read list, null for none); and, where the cache outlives the process, the
 * instance's `buildInfo` field holding the list's JSON (else null).
 */
export interface LoaderRecords {
  field: string | null
  set: (resource: string, reads: PlanReads | null) => void
}

/**
 * How the loader reports its diagnostics, and where it records them with
 * their positions: the host locates them after the seal
 * (`locateDiagnostics`).
 */
export const LOCATED_DIAGNOSTICS: LocatedDiagnosticsOptions = {
  field: 'tanstack.router.diagnostics',
  errorName: 'TanStackRouterCompilerError',
  warningName: 'TanStackRouterCompilerWarning',
  tag: '[tanstack-router]',
}

function diagnosticError(d: LocatedDiagnostic): Error {
  const error = new Error(d.message)
  error.name =
    d.severity === 'error'
      ? LOCATED_DIAGNOSTICS.errorName
      : LOCATED_DIAGNOSTICS.warningName
  return error
}

export function createLoaderImpl(
  compiler: RouterCompiler,
  /** The compiler's environment (read at its first module). */
  env: () => { name: string; type: 'client' | 'server' },
  /** The recorder of the emitted maps' texts (read at its first module). */
  recordMapText: () => RecordMapText | null,
  records: LoaderRecords,
): LoaderImpl {
  return async (ctx, bytes, inputMap) => {
    const id = webpackResourceId(ctx.resource)
    let source: string | undefined
    const result = await compiler.transform({
      id,
      code: () => (source ??= loaderText(bytes)),
      env: env(),
      wantMap: ctx.sourceMap !== false,
      // webpack-sources counts the map's lines at LF only
      lines: 'lf',
      // (a route file imported as its text, `asset/source`, stays its text)
      moduleType: () =>
        ctx._module?.type?.startsWith('asset') ? 'asset' : 'js',
    })
    const buildInfo = ctx._module?.buildInfo
    const reads = result.kind === 'compiled' ? result.output.reads : null
    records.set(ctx.resource, reads)
    if (records.field !== null && buildInfo) {
      // (the bundler keeps a custom field of the module's previous build)
      buildInfo[records.field] = reads ? JSON.stringify(reads) : NO_READS_RECORD
    }
    if (result.kind === 'pass') {
      return { code: bytes, map: inputMap }
    }
    if (result.kind === 'empty') {
      // (a map that maps nothing: none)
      return { code: result.code, map: undefined }
    }
    const { output: out, file } = result
    const text = source!
    for (const dep of out.dependencies) {
      if (dep !== file) {
        ctx.addDependency(dep)
      }
    }
    const located: Array<LocatedDiagnostic> = []
    const locate = (d: LocatedDiagnostic) => {
      located.push(d)
      return diagnosticError(d)
    }
    // (a split chunk's compile reads the file its route module did, and has
    // that compile's diagnostics: the route module, whose output imports the
    // chunk, reports them; an error emitted there does not stop the chunk's
    // build)
    if (!result.derived) {
      compiler.report(out, file, text, {
        error: (d, at) =>
          ctx.emitError(locate(locatedDiagnostic('error', d.message, at))),
        warn: (d, at) =>
          ctx.emitWarning(locate(locatedDiagnostic('warning', d.message, at))),
      })
    }
    if (buildInfo) {
      // (the module's, as its compile is: the bundler keeps a custom field
      // of the module's previous build)
      if (located.length > 0) {
        buildInfo[LOCATED_DIAGNOSTICS.field] = located
      } else {
        delete buildInfo[LOCATED_DIAGNOSTICS.field]
      }
    }
    if (result.unchanged) {
      return { code: bytes, map: inputMap }
    }
    return {
      code: out.code,
      map: composeLoaderMap(out.map, ctx, text, inputMap, recordMapText()),
    }
  }
}
