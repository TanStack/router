/**
 * What generated text names, where it stands in the source: the bodies of
 * edits, placeholders and appends, the placeholders of claims (each claim's,
 * naming something or not: its owner exists for it). A
 * reference of the source has a position and a binding; so has a name a
 * planner wrote. The closure and the mark read both the same way.
 */
import { symRefsOf } from '../clusters'
import type { Range } from '../header'
import type { SymbolId } from '../symbols'
import type { RegionId } from '../units'
import type {
  EditScope,
  Frag,
  GenFrag,
  OutputId,
  OutputView,
  RangeNode,
  RewriteSet,
} from '../rewrite'

export interface Named {
  at: number
  end: number
  syms: Array<SymbolId>
  /** Where it applies (null: a claim's placeholder, where the claim is in scope). */
  scope: EditScope | null
  node: RangeNode
  /**
   * The region whose text holds it: an edit's is the text it rewrites; a
   * placeholder, a claim's or an append stands at its node's place, in the
   * region around a claimed node (`parentOf`).
   */
  holder: RegionId | null
}

/** Whether a body names a symbol (`symRefsOf` would return one). */
function names(body: ReadonlyArray<Frag | GenFrag>): boolean {
  for (const f of body) {
    if (f.k === 'ref') {
      return true
    }
    if (f.k === 'text') {
      for (const p of f.parts) {
        if (typeof p !== 'string') {
          return true
        }
      }
    }
  }
  return false
}

export class NamedText {
  private list: Array<Named> | null = null

  constructor(private readonly rewrites: RewriteSet) {}

  /** Every name generated text holds, by position. */
  all(): ReadonlyArray<Named> {
    if (this.list !== null) {
      return this.list
    }
    const list: Array<Named> = []
    const { rewrites } = this
    const { regions } = rewrites
    const add = (
      n: RangeNode,
      body: ReadonlyArray<Frag | GenFrag>,
      scope: EditScope | null,
      place: boolean,
    ) => {
      // (most bodies name nothing: no list for them; a claim's place is its
      // owner's reason to exist)
      if (names(body) || (place && scope === null)) {
        list.push({
          at: n.start,
          end: n.end,
          syms: symRefsOf(body),
          scope,
          node: n,
          holder:
            place && n.claim !== null
              ? regions.parentOf(n.claim.region)
              : regions.innermostAt(n.start, n.end),
        })
      }
    }
    const visit = (n: RangeNode) => {
      if (n.edits !== null) {
        for (const e of n.edits) {
          add(n, e.body, e.scope, false)
        }
      }
      if (n.places !== null) {
        for (const p of n.places) {
          add(n, p.body, p.scope, true)
        }
      }
      if (n.claim !== null) {
        add(n, n.claim.placeholder, null, true)
      }
      for (const a of n.appends ?? []) {
        add(n, a.body, a.scope, true)
      }
      for (const c of n.children) {
        if (c.marked) {
          visit(c)
        }
      }
    }
    if (rewrites.regions.marked) {
      visit(rewrites.regions.module)
    }
    this.list = list
    return list
  }

  /** Whether `n` stands in `output`'s text (its scope; not whether the text around it renders). */
  applies(n: Named, output: OutputId, view: OutputView): boolean {
    return n.scope !== null
      ? this.rewrites.inScope(n.scope, output)
      : view.isClaimed(n.node)
  }

  /** The names standing inside `range`. */
  in(range: Range, visit: (n: Named) => void): void {
    const list = this.all()
    let lo = 0
    let hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (list[mid]!.at < range.start) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    for (let i = lo; i < list.length && list[i]!.at < range.end; i++) {
      visit(list[i]!)
    }
  }
}
