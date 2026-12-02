/**
 * Where an importer's raw text names a denied file it reaches by an import
 * the compiler does not read (an asset URL, a package module the compiler
 * does not compile): the string literal a report locates (a rare path:
 * nothing of it is computed while compiling).
 */
import path from 'node:path'
import {
  forEachChild,
  langFromId,
  parseModule,
} from '@tanstack/router-utils/compiler'
import type { YukuNode as Node } from '@tanstack/router-utils/compiler'

/**
 * Whether `specifier`, imported from `importer`, may be `file`: a relative
 * path naming it (with or without its extension, or its directory's index);
 * another (an alias, a package) naming its file name.
 */
function mayName(specifier: string, importer: string, file: string) {
  const names = (base: string) => {
    const rest = file.slice(base.length)
    return (
      file.startsWith(base) &&
      (rest === '' || /^(?:\/index)?\.[^./]+$/.test(rest))
    )
  }
  return /^\.\.?\//.test(specifier)
    ? names(path.posix.resolve(path.posix.dirname(importer), specifier))
    : names(`${path.posix.dirname(file)}/${path.posix.basename(specifier)}`) &&
        !specifier.endsWith('/')
}

type Literals = Array<{ offset: number; specifier: string }>

let last: { text: string; importer: string; literals: Literals } | null = null

/** `importer`'s JavaScript and where it starts: its text, or each `<script>` element of a markup file (`.vue`, `.svelte`). */
function scriptsOf(
  text: string,
  importer: string,
): Array<{
  code: string
  at: number
  lang: NonNullable<ReturnType<typeof langFromId>>
}> {
  const lang = langFromId(importer)
  if (lang) {
    return [{ code: text, at: 0, lang }]
  }
  return [...text.matchAll(/(<script\b([^>]*)>)([\s\S]*?)<\/script>/g)].flatMap(
    (m) => {
      const l = langFromId(`x.${/\blang=["']?(\w+)/.exec(m[2]!)?.[1] ?? 'js'}`)
      return l ? [{ code: m[3]!, at: m.index + m[1]!.length, lang: l }] : []
    },
  )
}

/** The string literals of `importer`'s JavaScript, by offset (none when it does not parse); the last text's are kept. */
function literalsOf(text: string, importer: string): Literals {
  if (last?.text === text && last.importer === importer) {
    return last.literals
  }
  const literals: Literals = []
  for (const { code, at, lang } of scriptsOf(text, importer)) {
    const parsed = parseModule(code, { lang, path: importer, semantic: false })
    if (!parsed.ok) {
      continue
    }
    const visit = (n: Node) => {
      if (n.type === 'Literal' && typeof n.value === 'string') {
        literals.push({ offset: at + n.start, specifier: n.value })
      }
      forEachChild(n, visit)
    }
    visit(parsed.file.program)
  }
  last = { text, importer, literals }
  return literals
}

/**
 * The first string literal of `text` that names `file` as `importer` would
 * import it (a path, relative or through an alias: `'./Chart.vue'`,
 * `'@/components/Chart.vue'`), and its offset.
 */
export function literalNaming(
  text: string,
  importer: string,
  file: string,
): { offset: number; specifier: string } | null {
  return (
    literalsOf(text, importer).find(
      ({ specifier }) =>
        specifier.includes('/') && mayName(specifier, importer, file),
    ) ?? null
  )
}

/** `file` as a specifier relative to `importer` (`./x.ts`, `../lib/x.ts`). */
export function relativeSpecifier(importer: string, file: string): string {
  const rel = path.posix.relative(path.posix.dirname(importer), file)
  return rel.startsWith('./') || rel.startsWith('../') ? rel : `./${rel}`
}
