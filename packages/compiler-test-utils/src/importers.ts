/**
 * Real importers and load probes instead of inventories (SPEC G9, §5.3,
 * §5.6): export lists and generated names are free; what an importer gets and
 * which modules load is observed.
 */
import { expect } from 'vitest'

const loadedKey = 'tanstack.compiler-test-utils.loaded'

/**
 * An expression evaluating to the names `loadMarker` recorded in its realm,
 * in load order (an empty array when none).
 */
export const loadedModulesExpression = `(globalThis[Symbol.for(${JSON.stringify(loadedKey)})] ?? [])`

/**
 * A statement recording `name` in its realm when the module containing it
 * evaluates. Valid in any JavaScript or TypeScript module.
 */
export function loadMarker(name: string) {
  return `;(globalThis[Symbol.for(${JSON.stringify(loadedKey)})] ??= []).push(${JSON.stringify(name)});\n`
}

/**
 * Asserts that none of `forbidden` is in `loaded` (names recorded by
 * `loadMarker`, or module ids).
 */
export function expectNotLoaded(
  loaded: ReadonlyArray<string>,
  forbidden: Array<string>,
) {
  expect(
    forbidden.filter((name) => loaded.includes(name)),
    'forbidden modules that loaded',
  ).toEqual([])
}
