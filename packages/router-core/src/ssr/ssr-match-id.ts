// Inlined match ids must not look like relative URLs to crawlers, and must only
// contain characters that are valid in the HTML input stream. '#' cannot come
// from a decoded pathname or an encoded param, Seroval emits it unescaped, and
// it keeps the HTML one-byte: a single char above U+00FF makes V8 widen the
// whole concatenated HTML string to two bytes per char, which slows SSR.
// The client compares ids in this encoded form, so no decoder is needed.
//
// The same encoding is used for SSR manifest route keys: route ids such as
// '/{-$locale}/gallery' would otherwise be inlined as object keys that
// crawlers request as URLs (https://github.com/TanStack/router/issues/9110).
// Client manifest lookups apply this function to the raw route id, so the
// internal route id stays unchanged everywhere else.
export function dehydrateSsrMatchId(id: string): string {
  return id.replaceAll('/', '#')
}
