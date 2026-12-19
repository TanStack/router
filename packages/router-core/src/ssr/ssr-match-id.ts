// Inlined match and manifest route ids must not look like relative URLs to
// crawlers, and must only contain characters that are valid in the HTML input
// stream. '#' cannot come from a decoded pathname, a route id, or an encoded
// param, Seroval emits it unescaped, and it keeps the HTML one-byte: a single
// char above U+00FF makes V8 widen the whole concatenated HTML string to two
// bytes per char, which slows SSR.
export function dehydrateSsrMatchId(id: string): string {
  return id.replaceAll('/', '#')
}

export function hydrateSsrMatchId(id: string): string {
  return id.replaceAll('#', '/')
}
