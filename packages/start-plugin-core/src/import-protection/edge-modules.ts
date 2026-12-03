/**
 * Edge modules (J6.3, J6.8): the per-edge module a
 * violating import is substituted with, its two states, the mock runtime of
 * an environment, and the ids hosts serve them under.
 *
 * - `mock`: a module that owns its exports (string export names: any
 *   spelling), each a `/* @__PURE__ *\/` mock creation, so a build's bundler
 *   keeps it where a binding of it survives; an evaluated mock (a bare
 *   import, `import()`, `require()`, a type-only import a host may keep, a
 *   marker, a module that is its own violation: `EdgeModuleContent.evaluated`)
 *   also keeps one call of a global (`EVALUATED_GLOBAL`), so the bundler keeps it wherever the
 *   import runs. A mock in the client bundle's chunks is a violation (SPEC
 *   J6.4); what the denied module itself does is not read.
 * - `allowed` (`allowImport` → true): a transparent re-export of the real
 *   module, side effects left to the bundler. The mock is never produced for
 *   it: the host asks before it loads the module (`ImportProtectionEnv.confirm`).
 * - the runtime (one per environment, side-effect free): the recursive
 *   mock Proxy with the `mockAccess` diagnostics, in every environment and
 *   mode (J6.3).
 */
import path from 'node:path'
import {
  canonicalJson,
  digestOf,
  isValidIdentifier,
  normalizePath,
  pathOfId,
  stringLiteral,
} from '@tanstack/router-utils/compiler'
import {
  CLIENT_ENV_SUGGESTIONS,
  PATTERN_IMPORT_SUGGESTION,
  SPECIFIER_SLOT,
  serverEnvSuggestions,
} from './trace'
import type { RealLift } from '@tanstack/router-utils/compiler'
import type { ImportProtectionConfig, MockAccess } from './config'
import type { EnvType, RuleRef } from './rules'
import type { CompileStartFrameworkOptions } from '../types'

const EDGE_MODULE_PREFIX = 'tanstack-start-ip:'

/** A mock's value as text (its `toString()`, `toJSON()`, `${mock}`); a host's text asset of a denied file too. */
export const MOCK_TEXT = '[import-protection mock]'

/** One of our modules: a per-edge module (by its content's digest, `edgeModuleKey`) or an environment's runtime. */
type EdgeModuleRef =
  | { env: string; kind: 'edge'; key: string }
  | { env: string; kind: 'runtime' }

/**
 * How a host names our modules: the module's id (the runtime specifier
 * edge modules import; Rspack: the stub file), the request an importer
 * imports an edge module by, and the module a bundler id or resource names
 * (any query, `\0` or `/@id/__x00__` prefix; null when it is not ours).
 */
export interface EdgeModuleIds {
  specifier: (ref: EdgeModuleRef) => string
  request: (key: string, content: EdgeModuleContent) => string
  parse: (idOrResource: string) => EdgeModuleRef | null
  /** The content a request or resource carries (Rspack); null otherwise. */
  content?: (id: string) => EdgeModuleContent | null
}

/** `<env>/edge.<key>` or `<env>/runtime`. */
function edgeModuleName(ref: EdgeModuleRef): string {
  const env = encodeURIComponent(ref.env)
  return ref.kind === 'edge' ? `${env}/edge.${ref.key}` : `${env}/runtime`
}

function parseEdgeModuleName(name: string): EdgeModuleRef | null {
  const slash = name.indexOf('/')
  if (slash <= 0) {
    return null
  }
  let env: string
  try {
    env = decodeURIComponent(name.slice(0, slash))
  } catch {
    return null
  }
  const rest = name.slice(slash + 1)
  if (rest === 'runtime') {
    return { env, kind: 'runtime' }
  }
  if (/^edge\.[\w-]+$/.test(rest)) {
    return { env, kind: 'edge', key: rest.slice('edge.'.length) }
  }
  return null
}

/**
 * Vite / Rolldown ids: importers import `tanstack-start-ip:<name>`, which
 * the host's `resolveId` turns into `\0tanstack-start-ip:<name>`
 * (`resolveViteEdgeModuleId`); `load` parses any form, with any query.
 */
export const viteEdgeModuleIds: EdgeModuleIds = {
  specifier: (ref) => `${EDGE_MODULE_PREFIX}${edgeModuleName(ref)}`,
  request: (key, content) =>
    viteEdgeModuleIds.specifier({ env: content.env, kind: 'edge', key }),
  parse(id) {
    let s = pathOfId(id)
    if (s.startsWith('\0')) {
      s = s.slice(1)
    } else if (s.startsWith('/@id/__x00__')) {
      s = s.slice('/@id/__x00__'.length)
    }
    if (!s.startsWith(EDGE_MODULE_PREFIX)) {
      return null
    }
    return parseEdgeModuleName(s.slice(EDGE_MODULE_PREFIX.length))
  },
}

/** Vite `resolveId`: our specifiers resolve to `\0` ids (query kept); null for anything else. */
export function resolveViteEdgeModuleId(specifier: string): string | null {
  if (viteEdgeModuleIds.parse(specifier) === null) {
    return null
  }
  if (specifier.startsWith('\0')) {
    return specifier
  }
  if (specifier.startsWith('/@id/__x00__')) {
    return `\0${specifier.slice('/@id/__x00__'.length)}`
  }
  return `\0${specifier}`
}

/**
 * The global an evaluated mock calls (`EdgeModuleContent.evaluated`), with
 * optional chaining: nothing defines it, so the call does nothing, and no
 * bundler can prove it pure.
 */
const EVALUATED_GLOBAL = '__tss_ip'

/** The query of an Rspack edge module request that carries its content. */
const CONTENT_QUERY = 'tss-ip='

/** The query of an Rspack mock runtime request that names its environment. */
const RUNTIME_QUERY = 'tss-ip-runtime='

/** Rspack's resource query condition of a mock runtime (`rspackEdgeModuleIds`). */
export const RUNTIME_EDGE_QUERY = new RegExp(`^\\?${RUNTIME_QUERY}`)

/**
 * The query flag of an Rspack edge module whose mock is evaluated
 * (`EdgeModuleContent.evaluated`): it has effects whatever the `sideEffects`
 * of the package its file is under declares. The host's rule for it is
 * `EVALUATED_EDGE_QUERY`.
 */
const EVALUATED_FLAG = 'tss-ip-evaluated'

/** Rspack's resource query condition of an edge module `EVALUATED_FLAG` flags. */
export const EVALUATED_EDGE_QUERY = new RegExp(`^\\?${EVALUATED_FLAG}&`)

/**
 * Rspack ids: one real file (`stub`, under a `package.json` of its own)
 * with a query: an edge module's carries its content
 * (`?tss-ip=<base64url>`, its key the content's digest), the runtime's its
 * environment (`?tss-ip-runtime=<env>`). The resource is the module's
 * identity (persistent cache), and the loader builds the code from the
 * query, whatever environment a user's rule puts the file in: an importer
 * Rspack restores from its persistent cache in a new process requests a
 * module nothing registered, which its content defines.
 */
export function rspackEdgeModuleIds(stub: string): EdgeModuleIds {
  const file = normalizePath(stub)
  // (a `#` of the path escaped as `\0#`, as `realSpecifier` prints it: a
  // `#` starts a fragment in a webpack-family request)
  const request = file.replace(/#/g, '\0#')
  const contentOf = (query: string): EdgeModuleContent | null => {
    const at = query.indexOf(CONTENT_QUERY)
    if (at === -1 || (query[at - 1] !== '?' && query[at - 1] !== '&')) {
      return null
    }
    try {
      return JSON.parse(
        Buffer.from(
          query.slice(at + CONTENT_QUERY.length),
          'base64url',
        ).toString('utf8'),
      ) as EdgeModuleContent
    } catch {
      return null
    }
  }
  /** The query of a request or resource of the stub; null for any other. */
  const queryOf = (idOrResource: string): string | null => {
    const q = idOrResource.indexOf('?')
    return q !== -1 &&
      normalizePath(idOrResource.slice(0, q)).replace(/\0#/g, '#') === file
      ? idOrResource.slice(q)
      : null
  }
  return {
    specifier: (ref) =>
      ref.kind === 'edge'
        ? request
        : `${request}?${RUNTIME_QUERY}${encodeURIComponent(ref.env)}`,
    request: (_key, content) =>
      `${request}?${content.evaluated ? `${EVALUATED_FLAG}&` : ''}${CONTENT_QUERY}${Buffer.from(canonicalJson(content)).toString('base64url')}`,
    content: (id) => {
      const query = queryOf(id)
      return query === null ? null : contentOf(query)
    },
    parse(resource) {
      const query = queryOf(resource)
      if (query === null) {
        return null
      }
      if (query.startsWith(`?${RUNTIME_QUERY}`)) {
        try {
          return {
            env: decodeURIComponent(query.slice(RUNTIME_QUERY.length + 1)),
            kind: 'runtime',
          }
        } catch {
          return null
        }
      }
      const content = contentOf(query)
      return content
        ? { env: content.env, kind: 'edge', key: edgeModuleKey(content) }
        : null
    },
  }
}

/** What an edge module needs, in either state. Plain data (part of plan facts and Rspack buildInfo). */
export interface EdgeModuleContent {
  env: string
  edgeKey: string
  /** The specifier as the importer wrote it (diagnostics). */
  specifier: string
  /** The importer, root-relative (diagnostics). */
  importer: string
  /** The denied file, root-relative, for file and marker violations (diagnostics name it). */
  file: string | null
  /** Mock export names besides `default`, sorted: the target's export names and every name the importer reads. */
  names: Array<string>
  /** The real module (canonical id) the allowed state re-exports; null when it did not resolve. */
  resolved: string | null
  /**
   * What the allowed state's import of `resolved` lifts (`realId`): the
   * denial the importer's plan saw of the file itself (its marker: `all`;
   * its file rule only: `file`). Absent: the file is not denied by itself.
   */
  lift?: RealLift
  /** A loader request's loaders (Rspack), absolute: the allowed state's import keeps them. */
  loaders?: string
  /** The allowed state re-exports `default` too. */
  hasDefault: boolean
  /** The edge only evaluates the module (bare import): the allowed state imports it for its evaluation. */
  bare: boolean
  /**
   * The mock runs: it keeps a call of `EVALUATED_GLOBAL`, so the bundler keeps it
   * wherever the import runs (Vite `moduleSideEffects: true`, Rspack's
   * `EVALUATED_EDGE_QUERY` rule): an import that evaluates the module
   * whatever it reads (bare, `import()`, `require()`, `export {} from`, a
   * marker; not of an asset query), and a module that is its own violation (its importers are
   * code the compiler does not read; under its package's own `sideEffects`).
   */
  evaluated?: true
  /** The rule that denied it: `allowImport` is told, even for an importer a persistent cache restored whose record is not read yet. */
  rule: RuleRef
}

/** The key of an edge module: a digest of its content, edge key included (a new content is a new module id). */
export function edgeModuleKey(content: EdgeModuleContent): string {
  return digestOf(content)
}

/** Export names a mock can declare (`export { e as "…" }` needs well-formed Unicode). */
function exportable(name: string): boolean {
  return (
    name !== 'default' &&
    (name as string & { isWellFormed?: () => boolean }).isWellFormed?.() !==
      false
  )
}

/** What a production mock's metadata is made of (`mockModuleCode`); null: a dev server's mock. */
export type ProductionMock = Pick<ImportProtectionConfig, 'root' | 'mockAccess'>

/**
 * The name a production mock's report gives: the denied file relative to
 * the root (`../pkg/x.server.ts` for a file outside it: never the build
 * machine's absolute path; its base name on another drive), else the
 * specifier; nothing with `mockAccess: 'off'` (the runtime reports
 * nothing). Never the importer.
 */
function productionLabel(
  content: EdgeModuleContent,
  { root, mockAccess }: ProductionMock,
): string {
  if (mockAccess === 'off') {
    return ''
  }
  const name = content.file ?? content.specifier
  // (`file` is root-relative, or absolute outside the root; a specifier is
  // as written, absolute only for a file)
  if (!path.isAbsolute(name)) {
    return name
  }
  const relative = path.relative(root, name).replace(/\\/g, '/')
  return path.isAbsolute(relative) ||
    (content.file === null && relative.startsWith('../'))
    ? path.basename(name)
    : relative
}

/**
 * The mock state of an edge module (owns its exports; the call of
 * `EVALUATED_GLOBAL` when it is evaluated). Its metadata is what the runtime
 * of `production` (`mockRuntimeCode`) reads: in production, only the name
 * its report gives (`productionLabel`); in dev, the environment by the name
 * reports give it (`publicName`).
 */
export function mockModuleCode(
  content: EdgeModuleContent,
  runtimeSpecifier: string,
  production: ProductionMock | null,
  publicName: string = content.env,
): string {
  const meta = production
    ? productionLabel(content, production)
    : JSON.stringify({
        e: publicName,
        s: content.specifier,
        i: content.importer,
        ...(content.file !== null && { f: content.file }),
      })
  // (sorted and unique: the planner's and `selfViolationOf`'s)
  const names = content.names.filter(exportable)
  const lines = [
    `import { __mk${names.includes('then') ? ', __mkThen' : ''} } from ${stringLiteral(runtimeSpecifier, '"')};`,
    `const m = ${stringLiteral(meta, '"')};`,
  ]
  const exported: Array<string> = []
  names.forEach((name, i) => {
    const literal = stringLiteral(name, '"')
    // (a `then` export makes the namespace a thenable: `import()` and
    // `await` call it, and it settles them with a mock that is none)
    lines.push(
      `const e${i} = /* @__PURE__ */ ${name === 'then' ? '__mkThen(m)' : `__mk(m, ${literal})`};`,
    )
    exported.push(
      isValidIdentifier(name) ? `e${i} as ${name}` : `e${i} as ${literal}`,
    )
  })
  if (exported.length > 0) {
    lines.push(`export { ${exported.join(', ')} };`)
  }
  lines.push(`export default /* @__PURE__ */ __mk(m, "default");`)
  if (content.evaluated) {
    // (a call of a global: a bundler keeps it wherever it keeps the module,
    // as it would the real module's statements, under its package's
    // `sideEffects` too; a call of an import it may drop there)
    // (its label as a literal: Rolldown 1.2.19 drops the statement of a
    // side-effect-free dynamic entry when it reads a const the pure calls
    // read too)
    lines.push(`globalThis.${EVALUATED_GLOBAL}?.(${stringLiteral(meta, '"')});`)
  }
  return `${lines.join('\n')}\n`
}

/** The allowed state of an edge module: the real module, transparently (side effects left to the bundler). */
export function allowedModuleCode(
  content: EdgeModuleContent,
  realSpecifier: string,
): string {
  const real = stringLiteral(realSpecifier, '"')
  if (content.bare) {
    return `import ${real};\n`
  }
  return (
    `export * from ${real};\n` +
    (content.hasDefault ? `export { default } from ${real};\n` : '')
  )
}

/**
 * The mock runtime of an environment. `__mk` creates the recursive mock
 * (reads, calls, `new`, conversions never throw; `mockAccess` reports the
 * first call, construction, conversion or write of each mocked import: a
 * renderer probing a mock, as React does a component, makes many). In
 * production (`production`: a build) the report is one line naming the
 * environment's type and the denied import (a mock's metadata is that name:
 * `mockModuleCode`), so the mocks of one denied file report once; the
 * runtime holds none of the longer text and reads no `process`.
 * `mock.foo().then(…)` runs its callback, with a mock that is not itself
 * thenable: a thenable resolving to itself makes `await` loop in microtasks,
 * freezing the tab or the whole server.
 */
export function mockRuntimeCode(
  mockAccess: MockAccess,
  framework: CompileStartFrameworkOptions,
  production: boolean,
  envType: EnvType,
): string {
  const messageCode = production
    ? `const message = ${stringLiteral(`[import-protection] Mocked import used in the ${envType} environment: `, '"')} + meta;`
    : developmentMessageCode(framework)
  return `const MODE = ${stringLiteral(mockAccess, '"')};
const seen = new Set();
function report(meta, action, path) {
  if (MODE === "off") return;
  if (seen.has(meta)) return;
  seen.add(meta);
  ${messageCode}
  const error = new Error(message);
  if (MODE === "warn") console.warn(error);
  else console.error(error);
}
function create(meta, name, settled) {
  const target = function () {};
  const children = Object.create(null);
  const proxy = new Proxy(target, {
    get(_target, prop) {
      if (prop === "__esModule") return true;
      if (prop === "default") return proxy;
      if (prop === "then") return settled ? undefined : (resolve, reject) => Promise.resolve(create(meta, name, true)).then(resolve, reject);
      if (prop === "catch") return () => Promise.resolve(create(meta, name, true));
      if (prop === "finally") return (f) => { if (f) f(); return Promise.resolve(create(meta, name, true)); };
      if (prop === Symbol.toPrimitive) return () => { report(meta, "toPrimitive", name); return ${JSON.stringify(MOCK_TEXT)}; };
      if (prop === "toString" || prop === "valueOf" || prop === "toJSON")
        return () => { report(meta, String(prop), name); return ${JSON.stringify(MOCK_TEXT)}; };
      if (typeof prop === "symbol") return undefined;
      if (!(prop in children)) children[prop] = create(meta, name + "." + prop);
      return children[prop];
    },
    apply() {
      report(meta, "call", name + "()");
      return create(meta, name + "()");
    },
    construct() {
      report(meta, "construct", "new " + name);
      return create(meta, "new " + name);
    },
    set(_target, prop) {
      report(meta, "set", name + "." + String(prop));
      return true;
    },
  });
  return proxy;
}
/* @__NO_SIDE_EFFECTS__ */
export function __mk(meta, name) {
  return create(meta, name);
}
/* @__NO_SIDE_EFFECTS__ */
export function __mkThen(meta) {
  return (resolve, reject) => Promise.resolve(create(meta, "then", true)).then(resolve, reject);
}
`
}

/** The development report's `message` (from the JSON metadata of `mockModuleCode`): what, where from, how it was used, suggestions. */
function developmentMessageCode(
  framework: CompileStartFrameworkOptions,
): string {
  const suggestions = {
    client: CLIENT_ENV_SUGGESTIONS.map((s) => `- ${s}`).join('\n'),
    server: serverEnvSuggestions(framework)
      .map((s) => `- ${s}`)
      .join('\n'),
    pattern: `- ${PATTERN_IMPORT_SUGGESTION}`,
  }
  return `const info = JSON.parse(meta);
  const env = info.e === "client" ? "client" : "server";
  // a module that is its own violation: no importer, the denied file (an unknown edge module has neither)
  const pattern = !info.i && info.f;
  const SUGGESTIONS = ${JSON.stringify(suggestions)};
  const message =
      "[import-protection] Mocked import used in the " + env + " environment" + (info.e !== env ? " (" + info.e + ")" : "") + "\\n\\n" +
      (pattern ? "" : "Denied import: \\"" + info.s + "\\"\\n") +
      (info.f ? "Denied file: " + info.f + "\\n" : "") +
      (pattern ? "Importer: an import the compiler does not read (a pattern import: import.meta.glob, an import() with a variable path, import.meta.webpackContext; or an import another plugin added)\\n" : info.i ? "Importer: " + info.i + "\\n" : "") +
      "Access: " + path + " (" + action + ")\\n\\n" +
      "Suggestions:\\n" + SUGGESTIONS[pattern ? "pattern" : env].split(${JSON.stringify(SPECIFIER_SLOT)}).join(info.s.replace(/[\\\\']/g, "\\\\$&")) + "\\n\\n" +
      "Further uses of this mock are not reported. To disable these runtime diagnostics, set importProtection.mockAccess: \\"off\\".";`
}
