/**
 * The items of a comma-separated list (declarators, pattern or object
 * properties) that leave it (F2): one helper for the core's removals
 * (`render.ts`) and for the planners' (`PlanContext.erase`).
 */
import { nextToken } from '../source'
import type { Node } from 'yuku'
import type { Range } from '../header'

/**
 * F2: removes the gone items of a comma-separated list, computed from the
 * list's final kept set: each run of gone items (pruned now, or erased
 * before) holding one pruned now is one range with the separator to its
 * next kept item (or from its previous one), so removals of neighbours
 * never partially overlap and a later run encloses the earlier one it grew
 * from. When every item is gone the range runs from the first item to past
 * the comma after the last (`{ , }` is no syntax); the brackets and what
 * stands before them stay. A declaration's declarators never all go here
 * (its statement goes instead).
 */
export function removeItems(
  code: string,
  items: ReadonlyArray<Node>,
  gone: (item: Node) => boolean,
  pruned: ReadonlySet<Node>,
  remove: (range: Range) => void,
): void {
  const prunedNow = (from: number, to: number) =>
    items.slice(from, to + 1).some((item) => pruned.has(item))
  if (items.every(gone)) {
    if (prunedNow(0, items.length - 1)) {
      const last = items[items.length - 1]!
      const next = nextToken(code, last.end)
      remove({
        start: items[0]!.start,
        end: code[next] === ',' ? next + 1 : last.end,
      })
    }
    return
  }
  for (let i = 0; i < items.length; i++) {
    if (!gone(items[i]!)) {
      continue
    }
    let j = i
    while (j + 1 < items.length && gone(items[j + 1]!)) {
      j++
    }
    if (prunedNow(i, j)) {
      const next = items[j + 1]
      const prev = items[i - 1]
      remove(
        next
          ? { start: items[i]!.start, end: next.start }
          : { start: prev!.end, end: items[j]!.end },
      )
    }
    i = j
  }
}
