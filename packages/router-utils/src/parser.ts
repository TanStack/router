/**
 * SWC Next, the parser of the compiler, its planners and the route generator.
 * Nothing else imports it: its version, its options and the few questions its
 * API leaves to the caller have this one place.
 */
import { parseSync } from '@swc-next/parser'
import { visitorKeys, walk as walkNodes } from '@swc-next/walker'
import type {
  BindingDeclaration,
  Comment,
  DiagnosticError,
  Identifier,
  JSXIdentifier,
  ModuleRecord,
  Node,
  ParseResult,
  Program,
  Binding as SwcBinding,
  Reference as SwcReference,
  Scope as SwcScope,
  Semantic as SwcSemantic,
} from '@swc-next/parser'
import type { WalkHooks } from '@swc-next/walker'

export type {
  CallExpression,
  Comment,
  Expression,
  Identifier,
  Node,
  ObjectExpression,
  Program,
  VariableDeclarator,
} from '@swc-next/parser'

// The semantic model's own types say `Node | undefined` of a reference's node.

/** Where a name is used. */
export interface Reference extends SwcReference {
  readonly node: Identifier | JSXIdentifier
  readonly scope: Scope
  readonly binding: Binding | null
}

/** A declared name, with every declaration merged into it. */
export interface Binding extends SwcBinding {
  readonly scope: Scope
  readonly references: ReadonlyArray<Reference>
}

export interface Scope extends SwcScope {
  readonly parent: Scope | null
  readonly bindings: ReadonlyMap<string, Binding>
  getBinding: (name: string) => Binding | null
}

interface Semantic extends SwcSemantic {
  readonly rootScope: Scope
  readonly scopes: ReadonlyArray<Scope>
  readonly bindings: ReadonlyArray<Binding>
  readonly references: ReadonlyArray<Reference>
  scopeOf: (node: Node) => Scope | null
  bindingOf: (node: Node) => Binding | null
  referenceOf: (node: Node) => Reference | null
}

export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

type SourceType = 'module' | 'script' | 'commonjs'

export interface ParseOptions {
  lang: Lang
  /** Defaults from the path's extension (`.cjs`, `.cts`: CommonJS), else a module. */
  sourceType?: SourceType
  /** The path, without a query. */
  path?: string
  /** Analyse scopes, bindings and references (default true). */
  semantic?: boolean
}

/** Why a source does not parse, at a range of it. */
export interface ParseError {
  message: string
  start: number
  end: number
}

type Parsed =
  | { ok: true; file: SourceFile }
  | { ok: false; errors: Array<ParseError> }

export function parse(source: string, options: ParseOptions): Parsed {
  const sourceType =
    options.sourceType ??
    (/\.c[jt]s$/.test(options.path ?? '') ? 'commonjs' : 'module')
  try {
    const result = parseSync(source, {
      lang: options.lang,
      sourceType,
      semantic: options.semantic !== false,
      // (an `import` declaration in CommonJS is an error only this pass reports)
      semanticErrors: sourceType === 'commonjs',
    })
    return { ok: true, file: new SourceFile(source, sourceType, result) }
  } catch (error) {
    return { ok: false, errors: parseErrors(error) }
  }
}

function parseErrors(error: unknown): Array<ParseError> {
  const diagnostics = (error as Partial<DiagnosticError> | null)?.diagnostics
  if (diagnostics !== undefined) {
    return diagnostics.filter((d) => d.severity === 'error')
  }
  // (the tree is decoded recursively: a chain of some thousand calls is
  // valid code, but more than the stack holds)
  if (error instanceof RangeError) {
    return [{ message: 'Code is nested too deeply to parse', start: 0, end: 0 }]
  }
  throw error
}

/**
 * A parsed source with its semantic model. It lives for one compile: nothing
 * cached may reach it, a node, a binding or a scope.
 */
export class SourceFile {
  readonly program: Program
  /** (Absent when the parse skipped it: `ParseOptions.semantic`.) */
  private readonly semantic: Semantic
  private allBindings: ReadonlyArray<Binding> | null = null
  private ids: Map<Binding, number> | null = null

  constructor(
    readonly source: string,
    readonly sourceType: SourceType,
    private readonly result: ParseResult & { readonly semantic?: SwcSemantic },
  ) {
    // (read here, so that a tree too deep to decode is an error of `parse`)
    this.program = result.program
    this.semantic = result.semantic as Semantic
  }

  get comments(): ReadonlyArray<Comment> {
    return this.result.comments
  }

  /** The import and export declarations, `import()` calls and `import.meta`s. */
  get module(): ModuleRecord {
    return this.result.module
  }

  /** The scope of the program's own declarations. */
  get rootScope(): Scope {
    return this.semantic.rootScope
  }

  get scopes(): ReadonlyArray<Scope> {
    return this.semantic.scopes
  }

  get references(): ReadonlyArray<Reference> {
    return this.semantic.references
  }

  /** Every binding, but for the `global` a `declare global` block brings (in a scope above `rootScope`). */
  get bindings(): ReadonlyArray<Binding> {
    if (this.allBindings === null) {
      const { bindings, rootScope } = this.semantic
      this.allBindings =
        rootScope.parent === null
          ? bindings
          : bindings.filter((b) => b.scope !== rootScope.parent)
    }
    return this.allBindings
  }

  /** The index of `binding` in `bindings`: what may stand for it where no parser object may be held. */
  idOf(binding: Binding): number {
    if (this.ids === null) {
      this.ids = new Map()
      for (const b of this.bindings) {
        this.ids.set(b, this.ids.size)
      }
    }
    return this.ids.get(binding)!
  }

  parentOf(node: Node): Node | null {
    return this.semantic.parentOf(node)
  }

  /** The nodes around `node`, innermost first. */
  *ancestors(node: Node): Generator<Node, void> {
    for (let n = this.parentOf(node); n !== null; n = this.parentOf(n)) {
      yield n
    }
  }

  /** The innermost node at `offset`. */
  nodeAt(offset: number): Node {
    let innermost: Node = this.program
    walk(this.program, {
      enter: (node, visit) => {
        if (node.start <= offset && offset < node.end) {
          innermost = node
        } else {
          visit.skip()
        }
      },
    })
    return innermost
  }

  /** What an identifier declares or refers to. */
  bindingOf(node: Node): Binding | null {
    return this.semantic.bindingOf(node)
  }

  referenceOf(node: Node): Reference | null {
    return this.semantic.referenceOf(node)
  }

  /** What one declaration of a name (an entry of `Binding.declarations`) says. */
  declarationOf(node: Node): BindingDeclaration | null {
    return this.semantic.declarationOf(node)
  }

  /** The scope `node` itself makes, or null. */
  scopeOf(node: Node): Scope | null {
    return this.semantic.scopeOf(node)
  }

  /** The innermost scope around `node`, the one it makes included. */
  scopeAround(node: Node): Scope {
    for (let n: Node | null = node; n !== null; n = this.parentOf(n)) {
      const scope = this.scopeOf(n)
      if (scope !== null) {
        return scope
      }
    }
    return this.rootScope
  }
}

/** The fields of each node type that hold its children, in source order. */
export const childKeys: Readonly<Record<string, ReadonlyArray<string>>> =
  visitorKeys

/** Visits `root` and what it holds, in source order. */
export const walk: (root: Node, hooks: WalkHooks<unknown, Node>) => void =
  walkNodes
