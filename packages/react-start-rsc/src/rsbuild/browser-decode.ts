/**
 * Rsbuild browser decode implementation.
 *
 * Bundler-owned rsbuild virtual modules re-export this module for browser-side
 * Flight decode.
 */

import {
  createFromFetch as decodeFlightFetch,
  createFromReadableStream as decodeFlightStream,
} from 'react-server-dom-rspack/client.browser'

// react-server-dom-rspack ships no declarations. The annotations keep the
// published declaration file free of imports from it.
export const createFromReadableStream: <T = unknown>(
  stream: ReadableStream<Uint8Array>,
  options?: object,
) => Promise<T> = decodeFlightStream

export const createFromFetch: <T = unknown>(
  fetchPromise: Promise<Response>,
  options?: object,
) => Promise<T> = decodeFlightFetch
