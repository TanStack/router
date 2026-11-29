/**
 * Questions about Yuku syntax trees with one answer for every reader: the
 * compiler core, its planners and the route generator. Yuku only: nothing
 * here imports the compiler.
 */
import type { Node } from 'yuku'

/**
 * The name of an object property's or class member's key as written (`a`,
 * `'a'`, `1`, `['a']`, `` [`a`] ``), or null: a private name, or a computed
 * key of any other expression.
 */
export function propertyKeyName(prop: Node): string | null {
  if (
    prop.type !== 'Property' &&
    prop.type !== 'PropertyDefinition' &&
    prop.type !== 'AccessorProperty' &&
    prop.type !== 'MethodDefinition'
  ) {
    return null
  }
  const key = prop.key
  if (prop.computed) {
    if (key.type === 'Literal' && typeof key.value === 'string') {
      return key.value
    }
    if (key.type === 'TemplateLiteral' && key.expressions.length === 0) {
      return key.quasis[0]!.value.cooked ?? null
    }
    return null
  }
  if (key.type === 'Identifier') {
    return key.name
  }
  if (key.type === 'Literal') {
    return typeof key.value === 'string' || typeof key.value === 'number'
      ? String(key.value)
      : null
  }
  return null
}
