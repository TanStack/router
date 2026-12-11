import { createRequire } from 'node:module'
import path from 'node:path'

import {
  describeHunk,
  matchesFileSpec,
  parseFileSpecs,
  repoRoot,
  revertHunk,
} from './git-diff.mjs'

/**
 * @typedef {import('./git-diff.mjs').FileChange} FileChange
 * @typedef {import('./git-diff.mjs').FileSpec} FileSpec
 *
 * @typedef {object} Unit
 * @property {string} label
 * @property {Map<string, string | null>} reverts repo-relative file -> its
 *   content with this unit reverted (null: file absent)
 *
 * @typedef {object} GroupSpec
 * @property {string} name
 * @property {FileSpec[]} specs
 */

/**
 * Parses `name=spec,spec`, where each spec is `glob[:from[-to]]`.
 * @param {string} value
 * @returns {GroupSpec}
 */
export function parseGroup(value) {
  const separator = value.indexOf('=')
  const name = value.slice(0, separator).trim()
  const specs = parseFileSpecs(value.slice(separator + 1))
  if (separator <= 0 || !name || specs.length === 0) {
    throw new Error(
      `Invalid --group ${JSON.stringify(value)}. Expected name=file[:from-to],file[:from-to]`,
    )
  }
  return { name, specs }
}

/**
 * @param {number} count
 * @param {string} noun
 */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`

/**
 * Content of `change` with the hunks at `indexes` reverted. Reverting every
 * hunk restores the base exactly, including absent files.
 * @param {FileChange} change
 * @param {number[]} indexes
 */
function revertHunks(change, indexes) {
  if (
    change.currentContent === null ||
    indexes.length === change.hunks.length
  ) {
    return change.baseContent
  }
  // Bottom-up, so earlier hunks keep their line numbers.
  return [...indexes]
    .sort((a, b) => change.hunks[b].newStart - change.hunks[a].newStart)
    .reduce(
      (content, index) => revertHunk(content, change.hunks[index]),
      change.currentContent,
    )
}

/**
 * Indexes of the hunks of `change` selected by any of `specs`. Files without
 * working tree content (deleted) can only be selected as a whole.
 * @param {FileChange} change
 * @param {FileSpec[]} specs
 */
function selectHunks(change, specs) {
  return change.hunks
    .map((_, index) => index)
    .filter((index) =>
      specs.some((spec) =>
        change.currentContent === null
          ? matchesFileSpec(spec, change.file)
          : matchesFileSpec(spec, change.file, ...change.hunks[index].span),
      ),
    )
}

/**
 * Splits changes into units that `hunks` reverts one at a time. Each group
 * becomes one unit and its hunks are not tested on their own. The remaining
 * hunks selected by `files` (all when empty) become one unit per hunk or per
 * file.
 * @param {FileChange[]} changes
 * @param {object} options
 * @param {'hunk' | 'file'} options.by
 * @param {FileSpec[]} [options.files]
 * @param {GroupSpec[]} [options.groups]
 * @returns {Unit[]}
 */
export function createUnits(changes, { by, files = [], groups = [] }) {
  /** @type {Map<FileChange, Set<number>>} */
  const claimed = new Map()
  /** @type {Unit[]} */
  const units = []
  for (const group of groups) {
    /** @type {Map<string, string | null>} */
    const reverts = new Map()
    let hunkCount = 0
    for (const change of changes) {
      const indexes = selectHunks(change, group.specs)
      if (indexes.length === 0) {
        continue
      }
      const taken = claimed.get(change) || new Set()
      for (const index of indexes) {
        if (taken.has(index)) {
          throw new Error(
            `${change.file}:${describeHunk(change.hunks[index], change.currentContent)} is in more than one --group`,
          )
        }
        taken.add(index)
      }
      claimed.set(change, taken)
      reverts.set(change.file, revertHunks(change, indexes))
      hunkCount += indexes.length
    }
    if (reverts.size === 0) {
      throw new Error(`--group ${group.name} selects no changed hunks`)
    }
    units.push({
      label: `group ${group.name} (${plural(hunkCount, 'hunk')} in ${plural(reverts.size, 'file')})`,
      reverts,
    })
  }

  for (const change of changes) {
    const taken = claimed.get(change)
    const indexes = (
      files.length === 0
        ? change.hunks.map((_, index) => index)
        : selectHunks(change, files)
    ).filter((index) => !taken?.has(index))
    if (indexes.length === 0) {
      continue
    }
    if (by === 'file' || change.currentContent === null) {
      const partial = indexes.length < change.hunks.length
      units.push({
        label: `${change.file} (${partial ? `${indexes.length} of ${change.hunks.length} hunks` : change.status})`,
        reverts: new Map([[change.file, revertHunks(change, indexes)]]),
      })
      continue
    }
    for (const index of indexes) {
      units.push({
        label: `${change.file}:${describeHunk(change.hunks[index], change.currentContent)}`,
        reverts: new Map([[change.file, revertHunks(change, [index])]]),
      })
    }
  }
  return units
}

/** @type {any} */
let typescript
function loadTypeScript() {
  typescript ??= createRequire(path.join(repoRoot, 'package.json'))(
    'typescript',
  )
  return typescript
}

/**
 * Names used as values in `text` that no declaration or import in the file
 * binds: globals and undeclared identifiers. Type-only references are ignored
 * because they do not reach the emitted code.
 * @param {string} fileName
 * @param {string} text
 * @returns {Set<string>}
 */
export function unboundValueNames(fileName, text) {
  const ts = loadTypeScript()
  const name = path.resolve('/', fileName)
  const sourceFile = ts.createSourceFile(
    name,
    text,
    ts.ScriptTarget.Latest,
    true,
  )
  const program = ts.createProgram({
    rootNames: [name],
    options: {
      noLib: true,
      noResolve: true,
      allowJs: true,
      checkJs: true,
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.Latest,
      types: [],
    },
    host: {
      getSourceFile: (/** @type {string} */ file) =>
        file === name ? sourceFile : undefined,
      getDefaultLibFileName: () => 'lib.d.ts',
      writeFile() {},
      getCurrentDirectory: () => '/',
      getCanonicalFileName: (/** @type {string} */ file) => file,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => '\n',
      fileExists: (/** @type {string} */ file) => file === name,
      readFile: () => undefined,
    },
  })

  /**
   * @param {any} node
   * @param {number} position
   * @returns {any}
   */
  function nodeAt(node, position) {
    const child = ts.forEachChild(node, (/** @type {any} */ child) =>
      child.getStart(sourceFile) <= position && position < child.end
        ? child
        : undefined,
    )
    return child ? nodeAt(child, position) : node
  }

  /** @param {any} node */
  function inTypePosition(node) {
    for (let current = node; current; current = current.parent) {
      if (
        (current.kind >= ts.SyntaxKind.FirstTypeNode &&
          current.kind <= ts.SyntaxKind.LastTypeNode) ||
        ts.isInterfaceDeclaration(current) ||
        ts.isTypeAliasDeclaration(current) ||
        (ts.isHeritageClause(current) &&
          current.token === ts.SyntaxKind.ImplementsKeyword)
      ) {
        return true
      }
    }
    return false
  }

  /** @type {Set<string>} */
  const names = new Set()
  for (const diagnostic of program.getSemanticDiagnostics(sourceFile)) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '')
    if (
      diagnostic.start === undefined ||
      !/^(Cannot find name|No value exists in scope)|because it was imported using 'import type'/.test(
        message,
      ) ||
      inTypePosition(nodeAt(sourceFile, diagnostic.start))
    ) {
      continue
    }
    names.add(
      text.slice(diagnostic.start, diagnostic.start + (diagnostic.length ?? 0)),
    )
  }
  return names
}

const SCRIPT_FILE = /\.[cm]?[jt]sx?$/

/**
 * Identifiers that a unit's reverted files use but no longer declare, and
 * that are unbound in neither the base nor the working tree version. Such a
 * revert makes the bundler treat the identifier as a global, so the unit only
 * makes sense together with the change that declares it.
 * @param {Unit} unit
 * @param {FileChange[]} changes
 * @param {(file: string, text: string) => Set<string>} [unbound] cached
 *   `unboundValueNames`
 * @returns {string[]}
 */
export function undeclaredAfterRevert(
  unit,
  changes,
  unbound = unboundValueNames,
) {
  const result = new Set()
  for (const [file, reverted] of unit.reverts) {
    const change = changes.find((candidate) => candidate.file === file)
    if (reverted === null || !change || !SCRIPT_FILE.test(file)) {
      continue
    }
    const known = new Set([
      ...(change.currentContent === null
        ? []
        : unbound(file, change.currentContent)),
      ...(change.baseContent === null ? [] : unbound(file, change.baseContent)),
    ])
    for (const name of unbound(file, reverted)) {
      if (!known.has(name)) {
        result.add(name)
      }
    }
  }
  return [...result].sort()
}
