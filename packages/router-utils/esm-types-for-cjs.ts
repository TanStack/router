/**
 * The parser is ESM-only: this package's CommonJS declaration files
 * (`.d.cts`) name its types in import mode, or a `.cts` consumer
 * type-checked under `module: node16` fails to resolve them (TS1479). A
 * `beforeWriteDeclarationFile` of `tanstackViteConfig`; a reference it
 * cannot rewrite (a value's: import attributes are for types) fails the
 * build.
 */
const AS_IMPORT = `{ 'resolution-mode': 'import' }`

/** A specifier's `type` modifier (`type Node`, not a name `type` itself: `type as T`). */
const TYPE_MODIFIER = /^(\s*)type\s+(?!as(?:\s|$))/

/** What follows a reference in import mode: a clause's attribute or an inline import's options. */
const IN_IMPORT_MODE =
  /^(?:\s+with\s*|\s*,\s*\{\s*with:\s*)\{\s*(['"])resolution-mode\1:\s*(['"])import\2\s*\}/

export function esmTypesForCjs(filePath: string, content: string): string {
  if (!/[\\/]dist[\\/]cjs[\\/]/.test(filePath)) {
    return content
  }
  const out = content.replace(
    /^(import(?: type)?|export type) \{([^}]*)\} from (['"])(@swc-next\/\w+)\3;$/gm,
    (_, clause: string, names: string, _quote: string, specifier: string) => {
      const types = names
        .split(',')
        .map((name) => name.replace(TYPE_MODIFIER, '$1'))
      const keyword = clause.split(' ')[0]!
      return `${keyword} type {${types.join(',')}} from '${specifier}' with ${AS_IMPORT};`
    },
  )
  // every reference, but in a comment, is in import mode
  const code = out.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  )
  for (const ref of code.matchAll(/(['"])@swc-next\/\w+\1/g)) {
    const end = ref.index + ref[0].length
    if (!IN_IMPORT_MODE.test(code.slice(end))) {
      const line = out.slice(
        out.lastIndexOf('\n', ref.index) + 1,
        out.indexOf('\n', end) === -1 ? undefined : out.indexOf('\n', end),
      )
      throw new Error(
        `${filePath}: a reference to the ESM-only ${ref[0]} is not in import mode (TS1479 for node16 CommonJS consumers): ${line.trim()}`,
      )
    }
  }
  return out
}
