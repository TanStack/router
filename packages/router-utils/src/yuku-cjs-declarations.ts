/**
 * Yuku is ESM-only: a package's CommonJS declaration files (`.d.cts`) name
 * its types in import mode, or a `.cts` consumer type-checked under
 * `module: node16` fails to resolve them (TS1479). A value re-export (`walk`)
 * becomes a declared constant of the import-mode type: an import attribute
 * is for types only. A `beforeWriteDeclarationFile` of `tanstackViteConfig`;
 * a reference to `yuku` left without the attribute fails the build.
 */
const AS_IMPORT = `{ 'resolution-mode': 'import' }`

/** A specifier's `type` modifier (`type Node`, not a name `type` itself: `type as T`). */
const TYPE_MODIFIER = /^(\s*)type\s+(?!as(?:\s|$))/

/** What follows a reference to `yuku` in import mode: a clause's attribute or an inline import's options. */
const IN_IMPORT_MODE =
  /^(?:\s+with\s*|\s*,\s*\{\s*with:\s*)\{\s*(['"])resolution-mode\1:\s*(['"])import\2\s*\}/

export function yukuTypesForCjs(filePath: string, content: string): string {
  if (!/[\\/]dist[\\/]cjs[\\/]/.test(filePath)) {
    return content
  }
  const out = content.replace(
    /^(import|export)( type)? \{([^}]*)\} from (['"])yuku\4;$/gm,
    (_, keyword: string, type: string | undefined, names: string) => {
      const specifiers = names.split(',')
      if (keyword === 'import' || type !== undefined) {
        const plain = specifiers.map((s) => s.replace(TYPE_MODIFIER, '$1'))
        return `${keyword} type {${plain.join(',')}} from 'yuku' with ${AS_IMPORT};`
      }
      const types: Array<string> = []
      const values: Array<string> = []
      for (const specifier of specifiers) {
        const name = specifier.trim()
        if (name === '') {
          continue
        }
        if (TYPE_MODIFIER.test(name)) {
          types.push(name.replace(TYPE_MODIFIER, ''))
        } else {
          const [imported, exported = imported] = name.split(/\s+as\s+/)
          values.push(
            `export declare const ${exported}: typeof import('yuku', { with: ${AS_IMPORT} }).${imported};`,
          )
        }
      }
      return [
        ...(types.length > 0
          ? [
              `export type { ${types.join(', ')} } from 'yuku' with ${AS_IMPORT};`,
            ]
          : []),
        ...values,
      ].join('\n')
    },
  )
  // every reference, but in a comment, is in import mode
  const code = out.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  )
  for (const ref of code.matchAll(/(['"])yuku\1/g)) {
    const end = ref.index + ref[0].length
    if (!IN_IMPORT_MODE.test(code.slice(end))) {
      const line = out.slice(
        out.lastIndexOf('\n', ref.index) + 1,
        out.indexOf('\n', end) === -1 ? undefined : out.indexOf('\n', end),
      )
      throw new Error(
        `${filePath}: a reference to the ESM-only 'yuku' is not in import mode (TS1479 for node16 CommonJS consumers): ${line.trim()}`,
      )
    }
  }
  return out
}
