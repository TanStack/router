/**
 * Yuku is ESM-only: a package's CommonJS declaration files (`.d.cts`) name
 * its types in import mode, or a `.cts` consumer type-checked under
 * `module: node16` fails to resolve them (TS1479). A value re-export (`walk`)
 * becomes a declared constant of the import-mode type: an import attribute
 * is for types only. A `beforeWriteDeclarationFile` of `tanstackViteConfig`.
 */
const AS_IMPORT = `{ 'resolution-mode': 'import' }`

export function yukuTypesForCjs(filePath: string, content: string): string {
  if (!/[\\/]dist[\\/]cjs[\\/]/.test(filePath)) {
    return content
  }
  return content.replace(
    /^(import|export)( type)? \{([^}]*)\} from 'yuku';$/gm,
    (_, keyword: string, type: string | undefined, names: string) => {
      if (keyword === 'import' || type !== undefined) {
        return `${keyword} type {${names}} from 'yuku' with ${AS_IMPORT};`
      }
      return names
        .split(',')
        .map((name) => {
          const [imported, exported = imported] = name.trim().split(/\s+as\s+/)
          return `export declare const ${exported}: typeof import('yuku', { with: ${AS_IMPORT} }).${imported};`
        })
        .join('\n')
    },
  )
}
