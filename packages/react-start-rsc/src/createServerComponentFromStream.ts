'use client'

import { use } from 'react'
import { trackPostProcessPromise } from '@tanstack/start-client-core'
import { createFromReadableStream as browserDecode } from 'virtual:tanstack-rsc-browser-decode'

import { awaitLazyElements } from './awaitLazyElements'
import { createRscProxy } from './createRscProxy'
import { unwrapRscCssEnvelope } from './rscCssEnvelope'
import type {
  AnyCompositeComponent,
  RscSlotUsageEvent,
  ServerComponentStream,
} from './ServerComponentTypes'

type StreamDecodeOptions = {
  cssHrefs?: Iterable<string>
  jsPreloads?: Iterable<string>
}

/**
 * Creates a renderable RSC proxy from a raw Flight stream.
 * Client-side only - used by the client serialization adapter for `renderServerComponent`.
 *
 * Returns a Proxy that:
 * - Can be rendered directly as `{data}` in JSX
 * - Supports nested access: `{data.foo.bar}`
 * - Masquerades as a React element
 */
export function createRenderableFromStream(
  stream: ReadableStream<Uint8Array>,
  options?: StreamDecodeOptions,
): any {
  const { getTree, streamWrapper, cssHrefs, jsPreloads } = setupStreamDecode(
    stream,
    options,
  )

  return createRscProxy(getTree, {
    stream: streamWrapper,
    cssHrefs,
    jsPreloads,
    renderable: true,
  })
}

/**
 * Creates a composite RSC proxy from a raw Flight stream.
 * Client-side only - used by the client serialization adapter for `createCompositeComponent`.
 *
 * Returns a Proxy that:
 * - NOT directly renderable
 * - Supports nested access: `src.foo.bar`
 * - Must be rendered via `<CompositeComponent src={...} />`
 */
export function createCompositeFromStream(
  stream: ReadableStream<Uint8Array>,
  options?: {
    slotUsagesStream?: ReadableStream<RscSlotUsageEvent>
  } & StreamDecodeOptions,
): AnyCompositeComponent {
  const { getTree, streamWrapper, cssHrefs, jsPreloads } = setupStreamDecode(
    stream,
    options,
  )

  return createRscProxy(getTree, {
    stream: streamWrapper,
    cssHrefs,
    jsPreloads,
    renderable: false,
    slotUsagesStream: options?.slotUsagesStream,
  })
}

/**
 * Shared stream decode setup for both renderable and composite.
 */
function setupStreamDecode(
  stream: ReadableStream<Uint8Array>,
  options?: StreamDecodeOptions,
): {
  getTree: () => unknown
  streamWrapper: ServerComponentStream
  cssHrefs: Set<string>
  jsPreloads: Set<string> | undefined
} {
  const cssHrefs = new Set(options?.cssHrefs ?? [])
  const jsPreloads = options?.jsPreloads
    ? new Set(options.jsPreloads)
    : undefined
  const shouldDeferDecode = cssHrefs.size > 0 || !!jsPreloads?.size

  let transformedTreePromise: Promise<unknown> | undefined

  const startDecode = () => {
    if (!transformedTreePromise) {
      // Promise for the tree with lazy elements awaited.
      transformedTreePromise = Promise.resolve(browserDecode(stream)).then(
        async (result) => {
          await awaitLazyElements(result, (href) => {
            cssHrefs.add(href)
          })
          const tree = unwrapRscCssEnvelope(result)
          // `use()` reads these, so a decoded tree renders without suspending.
          Object.assign(transformedTreePromise!, {
            status: 'fulfilled',
            value: tree,
          })
          return tree
        },
      )

      // Track the lazy element loading - prevents flash for RPC/RSC fetches.
      trackPostProcessPromise(transformedTreePromise)
    }

    return transformedTreePromise
  }

  if (!shouldDeferDecode) {
    // Start decoding eagerly during deserialization for non-SSR streams.
    startDecode()
  }

  const streamWrapper: ServerComponentStream = {
    createReplayStream: () => stream,
  }

  // Call `use()` even once decoded: React 19.3+ warns when a render that
  // suspended in `use()` finishes without calling it.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const getTree = () => use(startDecode())

  return { getTree, streamWrapper, cssHrefs, jsPreloads }
}
// Legacy export for backwards compatibility during migration
export const createServerComponentFromStream = createCompositeFromStream
