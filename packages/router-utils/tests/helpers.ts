/** Toy planners and an in-memory host: they drive the engine's interfaces, not J2–J6. */
import {
  RawFactsCache,
  ReaderMap,
  compileModule,
  createCompilerCaches,
  sameFileSpecifier,
  settleModule,
} from '../src/compiler'
import type {
  CompileInput,
  CompileOutput,
  CompilerCaches,
  EnvInfo,
  FileChange,
  HostServices,
  PlanContext,
  Planner,
  Unit,
} from '../src/compiler'
import type { Settlement } from '../src/compiler/pipeline'
import type { Node } from '../src/parser'

export const ROUTER_SPEC = 'toy-router'

let events = 0

/** The files whose plans a file event evicted (the reader map's, as on a Vite dev server), each environment's resolver `host`. */
export async function evictedBy(
  caches: CompilerCaches,
  change: FileChange,
  host: HostServices,
): Promise<Array<string>> {
  const readers = caches.readers!
  await readers.event(caches, `test\0${++events}`, change, 'client', () => host)
  const keys = [...caches.plans.keys()].flatMap((env) => readers.take(env))
  return [...new Set(keys.map((k) => k.canonicalId.split('?')[0]!))].sort()
}

export function envInfo(partial: Partial<EnvInfo> = {}): EnvInfo {
  return {
    name: 'client',
    type: 'client',
    mode: 'dev',
    ...partial,
  }
}

export function findRouteOptions(
  ctx: PlanContext,
): { unit: Unit; options: Node } | null {
  const { analysis, t1 } = ctx
  const exp = analysis.exports.find(
    (e) => e.kind === 'local' && e.name === 'Route',
  )
  if (!exp || exp.kind !== 'local' || exp.local === null) {
    return null
  }
  const uid = t1.declaringUnits.get(exp.local)?.[0]
  if (uid === undefined) {
    return null
  }
  const unit = t1.units[uid]!
  const node = unit.node
  if (
    node.type !== 'VariableDeclarator' ||
    !node.init ||
    node.init.type !== 'CallExpression'
  ) {
    return null
  }
  const arg = node.init.arguments[0]
  if (!arg || arg.type !== 'ObjectExpression') {
    return null
  }
  return { unit, options: arg }
}

export function propertyOf(
  options: Node,
  key: string,
): { prop: Node; value: Node } | null {
  if (options.type !== 'ObjectExpression') {
    return null
  }
  for (const p of options.properties) {
    if (
      p.type === 'Property' &&
      !p.computed &&
      p.key.type === 'Identifier' &&
      p.key.name === key
    ) {
      return { prop: p, value: p.value }
    }
  }
  return null
}

/** Splits `component` of `createFileRoute(...)({...})` into `?tsr-split=component`. */
export function toySplitPlanner(): Planner {
  const key = 'component'
  return {
    name: 'toy-split',
    tier: 1,
    gate: (t0) => t0.imports.some((i) => i.specifier === ROUTER_SPEC),
    plan(ctx) {
      const found = findRouteOptions(ctx)
      const p = found ? propertyOf(found.options, key) : null
      if (!p) {
        return
      }
      const valueRange = { start: p.value.start, end: p.value.end }
      const valueBinding =
        p.value.type === 'Identifier'
          ? (ctx.analysis.file.referenceOf(p.value)?.binding ?? null)
          : null
      const valueSym = valueBinding ? ctx.symbols.ofBinding(valueBinding) : null
      const declaringRanges =
        valueSym === null
          ? []
          : (ctx.t1.declaringUnits.get(valueSym) ?? []).map(
              (u) => ctx.t1.units[u]!.range,
            )
      const fallback =
        ctx.fallbackAt(valueRange) ??
        declaringRanges
          .map((r) => ctx.fallbackAt(r))
          .find((f) => f !== undefined)
      if (fallback) {
        ctx.setFacts('toy-split', { notSplittable: key })
        return
      }
      const output = ctx.declareOutput({
        kind: 'split',
        key,
        derived: { kind: 'split', value: key },
      })
      const derivedId = output.slice('derived:'.length)
      const split = ctx.names.alloc('TsrSplitComponent')
      const importer = ctx.names.alloc('tsrImportComponent')
      const lazy = ctx.names.alloc('lazyRouteComponent').sym
      const spec = sameFileSpecifier(derivedId)
      ctx.rewrites.addGenerated({
        body: [
          { k: 'text', parts: [`const ${importer.name} = () => import(`] },
          {
            k: 'spec',
            specifier: spec,
            edgeKey: ctx.edgeKey(spec, 'dynamic', 'runtime'),
            form: 'dynamic',
          },
          { k: 'text', parts: [')\n'] },
        ],
        declares: [importer.sym],
        effectful: false,
        anchor: { k: 'after-header' },
        home: 'auto',
        by: 'toy-split',
        imports: [
          {
            names: [{ imported: 'lazyRouteComponent', local: lazy }],
            spec: {
              k: 'spec',
              specifier: ROUTER_SPEC,
              edgeKey: ctx.edgeKey(ROUTER_SPEC, 'static', 'runtime'),
            },
          },
        ],
      })
      const region = ctx.region(valueRange, 'option-value')
      const owner = ctx.rewrites.addGenerated({
        body: [
          { k: 'text', parts: [`const ${split.name} = `] },
          { k: 'region', id: region },
          { k: 'text', parts: [`\nexport { ${split.name} as ${key} }\n`] },
        ],
        declares: [split.sym],
        effectful: false,
        anchor: { k: 'end' },
        home: output,
        by: 'toy-split',
      })
      if (valueSym !== null) {
        ctx.addRoot(output, { t: 'sym', id: valueSym })
      }
      ctx.rewrites.claim({
        region,
        owner,
        placeholder: [
          {
            k: 'text',
            parts: [
              '/* @__PURE__ */ ',
              { sym: lazy, ctx: 'callee' },
              '(',
              { sym: importer.sym },
              `, '${key}')`,
            ],
          },
        ],
        by: 'toy-split',
      })
    },
  }
}

export interface MemoryHostOptions {
  files: Record<string, string>
  resolve?: (
    specifier: string,
    importer: string,
    files: Record<string, string>,
  ) => string | { id: string; external: true } | null
  onRead?: (path: string) => Promise<void> | void
  onResolve?: (specifier: string, importer: string) => Promise<void> | void
  recognizer?: ConstructorParameters<typeof RawFactsCache>[0]['recognizer']
  markerSpecifiers?: ConstructorParameters<
    typeof RawFactsCache
  >[0]['markerSpecifiers']
  virtual?: Record<string, string>
  jsx?: ConstructorParameters<typeof RawFactsCache>[0]['jsx']
}

export class MemoryHost implements HostServices {
  readonly files: Record<string, string>
  readonly rawFacts: RawFactsCache
  readonly caches: CompilerCaches
  private readonly opts: MemoryHostOptions

  constructor(opts: MemoryHostOptions) {
    this.opts = opts
    this.files = { ...opts.files }
    this.rawFacts = new RawFactsCache({
      readFile: (p) => this.readFile(p),
      loadVirtual: (id) => Promise.resolve(opts.virtual?.[id] ?? null),
      recognizer: opts.recognizer,
      markerSpecifiers: opts.markerSpecifiers,
      jsx: opts.jsx,
    })
    this.caches = createCompilerCaches(this.rawFacts, {
      readers: new ReaderMap(),
    })
  }

  async resolve(
    specifier: string,
    importer: string,
  ): Promise<{ id: string; external?: boolean } | null> {
    await this.opts.onResolve?.(specifier, importer)
    if (this.opts.resolve) {
      const r = this.opts.resolve(specifier, importer, this.files)
      return typeof r === 'string' ? { id: r } : r
    }
    if (!specifier.startsWith('.')) {
      return null
    }
    const base = importer.split('?')[0]!
    const dir = base.slice(0, base.lastIndexOf('/'))
    const joined = normalize(`${dir}/${specifier}`)
    for (const cand of [
      joined,
      `${joined}.ts`,
      `${joined}.tsx`,
      `${joined}/index.ts`,
    ]) {
      if (cand in this.files) {
        return { id: cand }
      }
    }
    return null
  }

  async readFile(path: string): Promise<string | null> {
    await this.opts.onRead?.(path)
    return this.files[path] ?? null
  }

  loadVirtual(): Promise<string | null> {
    return Promise.resolve(null)
  }

  write(path: string, code: string): void {
    this.files[path] = code
  }

  compile(
    id: string,
    planners: Array<Planner>,
    extra: Partial<CompileInput> = {},
  ): Promise<CompileOutput | null> {
    return compileModule(this.inputOf(id, planners, extra), this, this.caches)
  }

  settle<T>(
    id: string,
    planners: Array<Planner>,
    use: (settlement: Settlement) => T | Promise<T>,
    extra: Partial<CompileInput> = {},
  ): Promise<T> {
    return settleModule(
      this.inputOf(id, planners, extra),
      this,
      this.caches,
      use,
    )
  }

  private inputOf(
    id: string,
    planners: Array<Planner>,
    extra: Partial<CompileInput>,
  ): CompileInput {
    const path = id.split('?')[0]!
    const code = extra.code ?? this.files[path]
    if (code === undefined) {
      throw new Error(`no such file: ${path}`)
    }
    return {
      id,
      code,
      inputMap: extra.inputMap,
      lang: extra.lang,
      inPlace: extra.inPlace,
      env: extra.env ?? envInfo(),
      planners,
      config: extra.config ?? { configKey: 'cfg', perPlanner: {} },
      wantMap: extra.wantMap ?? true,
      lines: extra.lines,
    }
  }
}

function normalize(p: string): string {
  const parts: Array<string> = []
  for (const seg of p.split('/')) {
    if (seg === '' && parts.length > 0) {
      continue
    }
    if (seg === '.') {
      continue
    }
    if (seg === '..') {
      parts.pop()
      continue
    }
    parts.push(seg)
  }
  return parts.join('/')
}

export function dedent(s: string): string {
  const lines = s.replace(/^\n/, '').split('\n')
  const indent = Math.min(
    ...lines
      .filter((l) => l.trim().length > 0)
      .map((l) => l.match(/^ */)![0].length),
  )
  return lines.map((l) => l.slice(indent)).join('\n')
}
