import { rootRouteId } from '../root'
import { escapeHtml } from '../utils'
import type { ServerManifest } from '../manifest'
import type { InitialHydrationScriptTags } from './hydrationScripts'

/**
 * Safari can hold a script with the `async` attribute back until the document
 * has ended. A page that streams for 3 seconds then ignores clicks for
 * 3 seconds. Safari never holds an `import()` back, so this source imports the
 * client entry in addition to its script element.
 *
 * - The app still starts once: a document has one instance of a module per URL.
 *   If something between the server and the browser has rewritten the URL, no
 *   element has it, and nothing is imported.
 * - The document only decides whether the entry is imported, never what. So
 *   injected markup, such as a late `<base>`, can't make this load anything
 *   that a content security policy would have blocked.
 * - After a failed `integrity` check, Safari would load the module again for the
 *   import, without a check. So an element with that attribute is left alone.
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
const inlineEntryImportSource = (src: string) =>
  `{let u=new URL(${escapeHtml(JSON.stringify(src))},document.baseURI).href,` +
  's=()=>{for(let e of document.scripts)' +
  'e.src==u&&!e.integrity&&import(u).catch(()=>{})};' +
  'requestAnimationFrame(()=>setTimeout(s));setTimeout(s,100)}'

/**
 * Adds the import to the last hydration script in front of the entry. A script
 * of its own would cost more, because `<Scripts>` renders each as a component.
 */
export function addInlineEntryImport(
  { before }: InitialHydrationScriptTags,
  manifest: ServerManifest | undefined,
) {
  const script = before[before.length - 1]
  // Classic (`iife`) output has no module to import.
  const src = manifest?.routes[rootRouteId]?.scripts?.find(
    ({ attrs }) => attrs?.type === 'module' && attrs.async,
  )?.attrs?.src
  if (script && typeof src === 'string') {
    script.children += inlineEntryImportSource(src)
  }
}
