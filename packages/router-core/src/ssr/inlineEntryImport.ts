import { rootRouteId } from '../root'
import type { ServerManifest } from '../manifest'
import type { InitialHydrationScriptTags } from './hydrationScripts'

/**
 * Safari can hold a script with the `async` attribute back until the document
 * has ended. A page that streams for 3 seconds then ignores clicks for
 * 3 seconds. Safari never holds an `import()` back, so this source imports the
 * client entry in addition to its script element.
 *
 * - The app still starts once: a document has one instance of a module per URL.
 *   The URL comes from the element, in case something between the server and
 *   the browser has rewritten it.
 * - The element stays, because the `load` event waits for it and not for an
 *   `import()`. It also reports errors, so the import ignores them.
 * - The import waits for the first frame. Otherwise Safari runs the whole app
 *   before the first paint. The timer is for pages without a frame, such as a
 *   page with almost no text in Safari.
 *
 * Safari holds scripts back that are ready before the first paint, since
 * version 14 (https://bugs.webkit.org/show_bug.cgi?id=208896). ES modules were
 * rarely ready that early until Safari 27.3 turned speculation rules on
 * (https://bugs.webkit.org/show_bug.cgi?id=305518), and almost always are
 * since. Remove this file once every supported Safari runs these scripts after
 * the first paint.
 */
const INLINE_ENTRY_IMPORT_SOURCE =
  '{let e=[...document.querySelectorAll("script[type=module][async]")].pop(),' +
  's=()=>import(e?.src).catch(()=>{});' +
  'requestAnimationFrame(()=>setTimeout(s));setTimeout(s,100)}'

/** Adds the import to the final script, which directly follows the entry. */
export function addInlineEntryImport(
  tags: InitialHydrationScriptTags,
  manifest: ServerManifest | undefined,
  nonce: string | undefined,
): InitialHydrationScriptTags {
  // Classic (`iife`) output has no module to import.
  const hasModuleEntry = manifest?.routes[rootRouteId]?.scripts?.some(
    ({ attrs }) => attrs?.type === 'module' && attrs.async,
  )
  if (!hasModuleEntry) {
    return tags
  }
  return {
    before: tags.before,
    boundary: {
      tag: 'script',
      attrs: { nonce },
      children:
        INLINE_ENTRY_IMPORT_SOURCE +
        (tags.boundary?.children ?? 'document.currentScript.remove()'),
    },
  }
}
