// Inlined match ids must not look like relative URLs to crawlers, and must only
// contain characters that are valid in the HTML input stream. '#' cannot come
// from a decoded pathname or an encoded param, Seroval emits it unescaped, and
// it keeps the HTML one-byte: a single char above U+00FF makes V8 widen the
// whole concatenated HTML string to two bytes per char, which slows SSR.
// The client compares ids in this encoded form, so no decoder is needed.
//
// The same encoding used to be applied to SSR manifest route keys, but
// '/' -> '#' is not injective for route ids (a custom id may contain '#'),
// so manifest keys now use the collision-free `encodeManifestRouteKey` in
// manifest.ts instead. Client manifest lookups apply that function to the
// raw route id, so the internal route id stays unchanged everywhere else.
export function dehydrateSsrMatchId(id: string): string {
  return id.replaceAll('/', '#')
}
