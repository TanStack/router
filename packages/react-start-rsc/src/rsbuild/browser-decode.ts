/**
 * Rsbuild browser decode implementation.
 *
 * Bundler-owned rsbuild virtual modules re-export this module for browser-side
 * Flight decode.
 */

// For the published declaration: only a doc comment is kept in it.
/** @ts-ignore `react-server-dom-rspack` has no types. */
export {
  createFromReadableStream,
  createFromFetch,
} from 'react-server-dom-rspack/client.browser'
