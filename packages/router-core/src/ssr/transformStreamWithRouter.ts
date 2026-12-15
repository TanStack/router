import { AsyncLocalStorage } from 'node:async_hooks'
import { Readable } from 'node:stream'
import { isPromise } from '../utils'
import {
  DOCUMENT_CLOSE_ANCHOR_INDEX,
  DOCUMENT_CLOSE_ANCHOR_NEEDLE,
  DOCUMENT_CLOSE_BYTES,
  SCRIPT_CLOSE_ANCHOR_INDEX,
  SCRIPT_CLOSE_ANCHOR_NEEDLE,
  SCRIPT_CLOSE_BYTES,
  advanceByteMatcher,
  advanceScriptCloseTail,
  encodeIntoBoundedChunk,
  encodeUtf8,
  findExactBytes,
  getExactBytesPrefixAtEnd,
} from './htmlBoundaryScanner'
import {
  HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
  HYDRATION_SCRIPT_BOUNDARY_ANCHOR_NEEDLE,
  HYDRATION_SCRIPT_BOUNDARY_BYTES,
  HydrationScriptOutputState,
} from './hydrationScripts'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import type { AnyRouter } from '../router'
import type { ByteMatcherState } from './htmlBoundaryScanner'
import type { HydrationScriptOutput } from './hydrationScripts'

export type TransformStreamWithRouterOptions = {
  /** Timeout for serialization to complete after app render finishes (default: 60000ms) */
  timeoutMs?: number
  /** Maximum lifetime of the stream transform. Defaults to twice timeoutMs. */
  lifetimeMs?: number
  /** Cancels the transform and releases SSR state when the request ends. */
  signal?: AbortSignal
  /**
   * Additional point after which the renderer guarantees that a router script
   * can be inserted. This is an adapter contract, not a user streaming policy.
   * The router boundary, canonical document close, and EOF are always safe.
   */
  rendererSafePoint?: 'script-close' | 'record-end'
  /**
   * Called exactly once when the stream is torn down due to abort/error/
   * cancel/timeout — NOT on natural successful completion. Use this to
   * abort a hidden producer upstream of any stream passed to this transform.
   * Errors thrown from this callback are swallowed.
   */
  onAbort?: (reason?: unknown) => void
}

export type TransformReadableStreamWithRouterOptions =
  TransformStreamWithRouterOptions & {
    /**
     * Optional readiness gate awaited before reading from the upstream stream.
     * Request abort, stream lifetime, external SSR cleanup, upstream stream
     * errors, and hydration failures remain observed while waiting.
     *
     * Producers whose upstream writable is backpressured while waiting must
     * reject `ready` (or abort `signal`) directly instead of waiting for a
     * backpressured writable abort to surface through `appStream`.
     */
    ready?: PromiseLike<unknown>
    /**
     * Called once when `ready` fulfills and the transform opens upstream reads.
     * Never called when `ready` is omitted or the transform terminates first.
     */
    onReady?: () => void
  }

type AppStreamValue = Uint8Array | string
/** Renderer output: UTF-8 bytes, or string records from a Node pipeable. */
type AppStream =
  | ReadableStream<Uint8Array>
  | ReadableStream<string>
  | ReadableStream<AppStreamValue>
  | NodeReadableStream<AppStreamValue>

export function transformPipeableStreamWithRouter(
  router: AnyRouter,
  routerStream: Readable,
  opts?: TransformStreamWithRouterOptions,
) {
  return Readable.fromWeb(
    createTransformedReadableStream(
      router,
      Readable.toWeb(routerStream) as AppStream,
      opts,
      false,
    ) as NodeReadableStream<Uint8Array>,
  )
}

export async function transformHtmlStringWithRouter(
  router: AnyRouter,
  html: string,
  opts?: TransformStreamWithRouterOptions,
) {
  const serverSsr = router.serverSsr
  if (!serverSsr) {
    throw new Error('Invariant failed: router.serverSsr is required')
  }
  const hydrationScripts = serverSsr.hydrationScripts
  if (hydrationScripts.reserveFastPath()) {
    try {
      opts?.signal?.throwIfAborted()
      serverSsr.setRenderFinished()
      return '<!DOCTYPE html>' + html
    } catch (error) {
      try {
        opts?.onAbort?.(error)
      } catch {
        // User cleanup must not block SSR cleanup.
      }
      throw error
    } finally {
      serverSsr.cleanup()
    }
  }

  // The merge path chunks string records itself.
  const appStream = new ReadableStream<string>({
    start(controller) {
      controller.enqueue('<!DOCTYPE html>')
      controller.enqueue(html)
      controller.close()
    },
  })
  const output = createTransformedReadableStream(router, appStream, opts, false)
  return readUtf8Stream(output)
}

async function readUtf8Stream(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

const DEFAULT_SERIALIZATION_TIMEOUT_MS = 60_000
const MAX_APPLICATION_STRING_CHUNK_BYTES = 64 * 1024
// Every UTF-16 code unit encodes to at most 3 UTF-8 bytes, so up to 21,845
// code units fits inside one 64 KiB application string chunk directly.
const MAX_DIRECT_APPLICATION_STRING_CODE_UNITS = Math.floor(
  MAX_APPLICATION_STRING_CHUNK_BYTES / 3,
)

function noop() {}

// Always allocate a fresh Uint8Array copy so retained bytes never share an
// ArrayBuffer with emitted chunks and Node Buffer.prototype.slice never
// retains a multi-MiB slab behind a tiny carry buffer.
function copyBytes(value: Uint8Array, start = 0, end = value.length) {
  const copy = new Uint8Array(end - start)
  copy.set(
    start === 0 && end === value.length ? value : value.subarray(start, end),
  )
  return copy
}

function isEmptyAppValue(value: AppStreamValue) {
  return typeof value === 'string' ? value.length === 0 : value.byteLength === 0
}

const ApplicationPhase = {
  BeforeBoundary: 0,
  Merge: 1,
  HeldClose: 2,
  PassThrough: 3,
} as const

type ApplicationPhase = (typeof ApplicationPhase)[keyof typeof ApplicationPhase]
type Termination = 'complete' | 'cancel' | 'failure'
type AppStreamReader = ReadableStreamDefaultReader<AppStreamValue>

function releaseReader(reader: AppStreamReader) {
  try {
    reader.releaseLock()
  } catch {
    // A nonstandard reader may still reject lock release.
  }
}

function cancelReader(reader: AppStreamReader, reason?: unknown) {
  const cancelled = reader.cancel(reason).catch(() => {})
  // Native readers close synchronously when cancel() starts. Release the lock
  // before an arbitrary underlying cancel promise has a chance to park.
  releaseReader(reader)
  return cancelled
}

function finalizeSsrStream(
  kind: Termination,
  reason: unknown,
  controller: ReadableStreamDefaultController<Uint8Array>,
  reader: AppStreamReader,
  serverSsr: NonNullable<AnyRouter['serverSsr']>,
  onAbort?: (reason?: unknown) => void,
) {
  try {
    if (kind === 'complete') {
      controller.close()
    } else if (kind === 'failure') {
      controller.error(reason)
    }
  } catch {
    // The stream already reached a terminal state.
  }

  const aborted = kind !== 'complete'
  if (aborted) {
    try {
      onAbort?.(reason)
    } catch {
      // User cleanup must not block SSR cleanup.
    }
  }

  const readerDone = aborted
    ? cancelReader(reader, reason)
    : releaseReader(reader)
  serverSsr.cleanup()
  return readerDone
}

function getLifetimeMs(opts?: TransformStreamWithRouterOptions) {
  return (
    opts?.lifetimeMs ??
    (opts?.timeoutMs ?? DEFAULT_SERIALIZATION_TIMEOUT_MS) * 2
  )
}

// External serverSsr.cleanup() severs router ownership. The transform must
// release the renderer, timers, listeners, and buffers immediately instead of
// retaining them until the lifetime backstop fires. AbortError identifies this
// intentional cancellation to downstream consumers.
function createCleanupAbortError() {
  const error = new Error('SSR stream transform aborted by router SSR cleanup')
  error.name = 'AbortError'
  return error
}

function listenForAbort(
  signal: AbortSignal | undefined,
  onAbort: (reason: unknown) => void,
) {
  if (!signal) {
    return undefined
  }
  const listener = () => onAbort(signal.reason)
  signal.addEventListener('abort', listener, { once: true })
  return () => signal.removeEventListener('abort', listener)
}

/**
 * Create a timer that does not keep the Node.js process alive when this
 * last-resort stream backstop is the only remaining work.
 *
 * Node's global `setTimeout()` returns a `Timeout` object with `unref()`.
 * Web-standard runtimes return a numeric timer ID instead. Cloudflare Workers
 * retain that Web behavior for global timers even when `nodejs_compat` is
 * enabled. Accessing an optional property on a numeric ID is safe, so timer
 * creation can normalize the Node-only capability without allocating a
 * wrapper object. The native handle is returned unchanged for `clearTimeout`.
 */
function setUnrefTimeout(callback: () => void, timeoutMs: number) {
  const handle = setTimeout(callback, timeoutMs)
  const portableHandle = handle as typeof handle & { unref?: () => void }
  portableHandle.unref?.()
  return handle
}

/**
 * Arm the shared teardown triggers of a transform stream: the lifetime
 * backstop timer, the request-abort listener, and the external-cleanup
 * listener. Returns a disarm function that `terminate()` calls exactly once;
 * teardown ordering must stay identical between the fast and merge paths.
 */
function armStreamLifecycle(
  serverSsr: NonNullable<AnyRouter['serverSsr']>,
  opts: TransformStreamWithRouterOptions | undefined,
  isTerminal: () => boolean,
  terminate: (kind: Termination, reason?: unknown) => unknown,
) {
  const signal = opts?.signal
  let lifetimeTimeoutHandle: ReturnType<typeof setTimeout> | undefined
  let stopAbortListener: (() => void) | undefined
  const disarm = () => {
    stopAbortListener?.()
    stopAbortListener = undefined
    if (signal && serverSsr.hydrationScripts.requestSignal === signal) {
      serverSsr.hydrationScripts.requestSignal = undefined
    }
    if (lifetimeTimeoutHandle !== undefined) {
      clearTimeout(lifetimeTimeoutHandle)
      lifetimeTimeoutHandle = undefined
    }
  }

  const lifetimeMs = getLifetimeMs(opts)
  lifetimeTimeoutHandle = setUnrefTimeout(() => {
    if (isTerminal()) {
      return
    }
    const error = new Error('Stream lifetime exceeded')
    console.warn(
      `SSR stream transform exceeded maximum lifetime (${lifetimeMs}ms), forcing cleanup`,
    )
    terminate('failure', error)
  }, lifetimeMs)
  stopAbortListener = listenForAbort(signal, (reason) => {
    terminate('failure', reason)
  })
  if (signal) {
    serverSsr.hydrationScripts.requestSignal = signal
  }
  // External serverSsr.cleanup() must release the reader, renderer, timer,
  // and buffers promptly — a parked pump only wakes through its own
  // subscriptions, and a discarded response never pulls at all.
  serverSsr.onCleanup(() => {
    if (!isTerminal()) {
      terminate('failure', createCleanupAbortError())
    }
  })
  return disarm
}

type AsyncContextSnapshot = ReturnType<typeof AsyncLocalStorage.snapshot>

type ExitCapableStorage = {
  exit?: <T>(callback: () => T) => T
}

const START_STORAGE_KEY = Symbol.for('tanstack-start:start-storage-context')
const EVENT_STORAGE_KEY = Symbol.for('tanstack-start:event-storage')

function tryCaptureAsyncSnapshot(): AsyncContextSnapshot | undefined {
  if (typeof AsyncLocalStorage?.snapshot !== 'function') {
    return undefined
  }
  try {
    // Runtimes such as unenv expose a throwing stub for AsyncLocalStorage.snapshot.
    return AsyncLocalStorage.snapshot()
  } catch {
    return undefined
  }
}

// Exits TanStack Start's AsyncLocalStorage instances before attaching long-lived
// promise reactions so an unresolved or shared readiness promise cannot pin
// request contexts on V8's PromiseReaction frame (even when lazy-imported).
function runOutsideRequestStorages(callback: () => void) {
  const globals = globalThis as Record<symbol, ExitCapableStorage | undefined>
  const startStorage = globals[START_STORAGE_KEY]
  const eventStorage = globals[EVENT_STORAGE_KEY]
  const runWithoutEvent = () => {
    if (typeof eventStorage?.exit === 'function') {
      eventStorage.exit(callback)
    } else {
      callback()
    }
  }
  if (typeof startStorage?.exit === 'function') {
    startStorage.exit(runWithoutEvent)
  } else {
    runWithoutEvent()
  }
}

type ReadinessSubscriber = {
  onReady: () => void
  onError: (error: unknown) => void
  runInRequestContext: AsyncContextSnapshot | undefined
  readerBox?: ReaderClosedBox
}

type ReaderClosedBox = {
  current: ReadinessSubscriber | undefined
  subscribers: Set<ReadinessSubscriber> | undefined
}

type SharedReadinessEntry = {
  subscribers: Set<ReadinessSubscriber>
}

// One reaction per shared readiness promise with removable subscribers so
// cancelling many transforms against a shared pending gate stays O(1) memory.
const sharedReadinessRegistry = new WeakMap<
  Promise<unknown>,
  SharedReadinessEntry
>()

function invokeReadinessCallback<TArgs extends Array<unknown>>(
  runInRequestContext: AsyncContextSnapshot | undefined,
  callback: (...args: TArgs) => void,
  ...args: TArgs
) {
  if (runInRequestContext) {
    runInRequestContext(callback, ...args)
  } else {
    callback(...args)
  }
}

function attachSharedReadinessReaction(
  readyPromise: Promise<unknown>,
  entry: SharedReadinessEntry,
) {
  const subscribers = entry.subscribers
  void readyPromise.then(
    () => {
      if (sharedReadinessRegistry.get(readyPromise) === entry) {
        sharedReadinessRegistry.delete(readyPromise)
      }
      for (const sub of subscribers) {
        subscribers.delete(sub)
        if (sub.readerBox) {
          sub.readerBox.current = undefined
          sub.readerBox.subscribers = undefined
        }
        invokeReadinessCallback(sub.runInRequestContext, sub.onReady)
      }
    },
    (error) => {
      if (sharedReadinessRegistry.get(readyPromise) === entry) {
        sharedReadinessRegistry.delete(readyPromise)
      }
      for (const sub of subscribers) {
        subscribers.delete(sub)
        if (sub.readerBox) {
          sub.readerBox.current = undefined
          sub.readerBox.subscribers = undefined
        }
        invokeReadinessCallback(sub.runInRequestContext, sub.onError, error)
      }
    },
  )
}

function ensureSharedReadinessEntry(readyPromise: Promise<unknown>) {
  let entry = sharedReadinessRegistry.get(readyPromise)
  if (!entry) {
    entry = { subscribers: new Set() }
    sharedReadinessRegistry.set(readyPromise, entry)
    runOutsideRequestStorages(() => {
      attachSharedReadinessReaction(readyPromise, entry!)
    })
  }
  return entry
}

function observeAsyncCallbackRejection(
  promise: PromiseLike<unknown>,
  onError: (error: unknown) => void,
) {
  const entry = ensureSharedReadinessEntry(Promise.resolve(promise))
  const subscriber: ReadinessSubscriber = {
    onReady: noop,
    onError,
    runInRequestContext: tryCaptureAsyncSnapshot(),
  }
  entry.subscribers.add(subscriber)
  return () => {
    entry.subscribers.delete(subscriber)
  }
}

function suppressReadyRejection(ready: PromiseLike<unknown> | undefined) {
  if (ready === undefined) {
    return
  }
  // Resolve user thenables in the originating request context before attaching
  // the detached shared handler.
  ensureSharedReadinessEntry(Promise.resolve(ready))
}

function cleanupFailedStreamCreation(
  serverSsr: NonNullable<AnyRouter['serverSsr']>,
  onAbort: TransformStreamWithRouterOptions['onAbort'],
  ready: PromiseLike<unknown> | undefined,
  error: unknown,
  reader?: AppStreamReader,
) {
  suppressReadyRejection(ready)
  // Notify the upstream producer before cancelling the reader so its onError
  // handler knows teardown was intentional.
  try {
    onAbort?.(error)
  } catch {
    // User cleanup must not block SSR cleanup.
  }
  if (reader) {
    void cancelReader(reader, error)
  }
  serverSsr.cleanup()
}

function attachReaderClosedHandler(
  reader: AppStreamReader,
  readerBox: ReaderClosedBox,
) {
  void reader.closed.then(noop, (error) => {
    const current = readerBox.current
    const subscribers = readerBox.subscribers
    readerBox.current = undefined
    readerBox.subscribers = undefined
    if (!current) {
      return
    }
    subscribers?.delete(current)
    invokeReadinessCallback(current.runInRequestContext, current.onError, error)
  })
}

function observeReadiness(
  ready: PromiseLike<unknown>,
  reader: AppStreamReader,
  onReady: () => void,
  onError: (error: unknown) => void,
) {
  // Resolve PromiseLike thenables in the originating request context so user
  // `then` implementations see their own AsyncLocalStorage store.
  const readyPromise = Promise.resolve(ready)
  const entry = ensureSharedReadinessEntry(readyPromise)
  const readerBox: ReaderClosedBox = {
    current: undefined,
    subscribers: entry.subscribers,
  }
  const subscriber: ReadinessSubscriber = {
    onReady,
    onError,
    runInRequestContext: tryCaptureAsyncSnapshot(),
    readerBox,
  }
  readerBox.current = subscriber
  entry.subscribers.add(subscriber)
  runOutsideRequestStorages(() => {
    attachReaderClosedHandler(reader, readerBox)
  })
  return () => {
    const current = readerBox.current
    const subscribers = readerBox.subscribers
    readerBox.current = undefined
    readerBox.subscribers = undefined
    if (current && subscribers) {
      subscribers.delete(current)
    }
  }
}

function encodeStringSource(value: string, offset: number) {
  const remaining = value.length - offset
  if (remaining <= MAX_DIRECT_APPLICATION_STRING_CODE_UNITS) {
    return {
      bytes: encodeUtf8(offset === 0 ? value : value.slice(offset)),
      read: remaining,
    }
  }
  const output = new Uint8Array(
    Math.min(MAX_APPLICATION_STRING_CHUNK_BYTES, value.length),
  )
  const { read, written } = encodeIntoBoundedChunk(value, offset, output)
  if (written === output.length) {
    return { bytes: output, read }
  }
  return {
    bytes:
      written * 2 < output.length
        ? output.slice(0, written)
        : output.subarray(0, written),
    read,
  }
}

export function transformReadableStreamWithRouter(
  router: AnyRouter,
  appStream: AppStream,
  opts?: TransformReadableStreamWithRouterOptions,
) {
  return createTransformedReadableStream(router, appStream, opts, true)
}

function createTransformedReadableStream(
  router: AnyRouter,
  appStream: AppStream,
  opts: TransformReadableStreamWithRouterOptions | undefined,
  allowReady: boolean,
) {
  const serverSsr = router.serverSsr
  if (!serverSsr) {
    if (allowReady) {
      suppressReadyRejection(opts?.ready)
    }
    throw new Error('Invariant failed: router.serverSsr is required')
  }
  const hydrationScripts = serverSsr.hydrationScripts

  let reader: AppStreamReader | undefined
  let ready: PromiseLike<unknown> | undefined
  let onReady: (() => void) | undefined
  let onAbort: TransformStreamWithRouterOptions['onAbort']
  let onAbortRead = false
  let readyRead = false
  try {
    reader = appStream.getReader() as AppStreamReader
    onAbortRead = true
    onAbort = opts?.onAbort
    if (allowReady) {
      readyRead = true
      ready = opts?.ready
      if (ready !== undefined) {
        onReady = opts?.onReady
      }
    }
    opts?.signal?.throwIfAborted()
    if (hydrationScripts.reserveFastPath()) {
      // Hydration already drained: pass application output through from the
      // first byte. The merge stream handles this with the same pass-through
      // it uses after hydration finishes mid-stream.
      return makeMergeStream(
        serverSsr,
        reader,
        undefined,
        opts,
        onAbort,
        ready,
        onReady,
      )
    }
    const hydrationOutput = hydrationScripts.claimOutput()
    if (hydrationOutput.state === HydrationScriptOutputState.Failed) {
      throw hydrationOutput.error
    }
    return makeMergeStream(
      serverSsr,
      reader,
      hydrationOutput,
      opts,
      onAbort,
      ready,
      onReady,
    )
  } catch (error) {
    if (!onAbortRead) {
      try {
        onAbort = opts?.onAbort
      } catch {
        // Ignore secondary getter failures while tearing down setup.
      }
    }
    if (allowReady && !readyRead) {
      try {
        ready = opts?.ready
      } catch {
        // Ignore secondary getter failures while tearing down setup.
      }
    }
    cleanupFailedStreamCreation(serverSsr, onAbort, ready, error, reader)
    throw error
  }
}

// The merge path searches only router- and renderer-owned ASCII delimiters.
// Whole and final application chunks leave zero-copy (each enqueued Uint8Array
// chunk must own an exclusive backing ArrayBuffer — never sharing a backing
// buffer across chunks or requests, including disjoint subarrays of a shared
// buffer or a reused module-level buffer), while mid-chunk splits copy the
// smaller side so emitted and retained slices never share a backing buffer.
// Without a hydration output the stream starts in pass-through.
function makeMergeStream(
  serverSsr: NonNullable<AnyRouter['serverSsr']>,
  reader: AppStreamReader,
  hydrationOutput: HydrationScriptOutput | undefined,
  opts: TransformStreamWithRouterOptions | undefined,
  onAbort: TransformStreamWithRouterOptions['onAbort'],
  ready: PromiseLike<unknown> | undefined,
  onReady: (() => void) | undefined,
) {
  const hydrationScripts = serverSsr.hydrationScripts
  let controller!: ReadableStreamDefaultController<Uint8Array>
  let terminal = false
  let waitingForReady = ready !== undefined
  let appDone = false
  let applicationPhase: ApplicationPhase = hydrationOutput
    ? ApplicationPhase.BeforeBoundary
    : ApplicationPhase.PassThrough
  let insertionBoundary = false

  let stopHydrationOutputListener: (() => void) | undefined
  let detachReadiness: (() => void) | undefined
  let detachOnReadyResult: (() => void) | undefined
  let appReadPending = false
  let settledAppRead: ReadableStreamReadValueResult<AppStreamValue> | undefined

  let appBytes: Uint8Array | undefined
  let appOffset = 0
  let documentCloseIndex: number | undefined
  let appString: string | undefined
  let appStringOffset = 0

  const useScriptCloseSafePoints = opts?.rendererSafePoint === 'script-close'
  const useRecordEndSafePoints = opts?.rendererSafePoint === 'record-end'

  // Both matchers are created on first use; pass-through never needs them.
  let barrierMatcher: ByteMatcherState | undefined
  let safePointMatcher: ByteMatcherState | undefined
  // Split document closes carry at most 13 bytes across chunks. This uses
  // findExactBytes + getExactBytesPrefixAtEnd instead of advanceByteMatcher
  // because `</body></html>` repeats its first byte (`<` at 0 and 7), which
  // violates the matcher's unique-first-byte resync precondition.
  let closeCarry: Uint8Array | undefined
  let closeCarryAtRecordEnd = false

  let pendingPullResolve: (() => void) | undefined
  let wakePending = false
  let yieldAfterBarrier = false
  // Assigned after the stream exists; `terminate` can run before that when an
  // already-cleaned owner fires its cleanup listener synchronously.
  let disarmLifecycle = (): void => {}

  function capturePullResolve(resolve: () => void) {
    pendingPullResolve = resolve
  }

  function parkPull() {
    return new Promise<void>(capturePullResolve)
  }

  function resolveParkedPull() {
    const resolve = pendingPullResolve
    if (!resolve) {
      return
    }
    pendingPullResolve = undefined
    resolve()
  }

  function onHydrationWake() {
    if (wakePending) {
      finishParkedPull()
    }
  }

  function finishParkedPull() {
    wakePending = false
    if (!pendingPullResolve) {
      return
    }
    if (terminal) {
      resolveParkedPull()
      return
    }
    if (waitingForReady) {
      return
    }
    if (applicationPhase === ApplicationPhase.PassThrough) {
      pullPassThrough()
    } else {
      pullMerge()
    }
  }

  // Returns true when a chunk was enqueued. Every process* function
  // propagates this boolean so pullMerge() emits at most one chunk per
  // downstream pull — the backpressure contract of this transform.
  function enqueueAppBytes(value: Uint8Array) {
    if (value.length === 0) {
      return false
    }
    controller.enqueue(value)
    return true
  }

  function finishAppChunk() {
    appBytes = undefined
    documentCloseIndex = undefined
    if (
      appString === undefined &&
      useRecordEndSafePoints &&
      closeCarry === undefined
    ) {
      insertionBoundary = true
    }
  }

  function emitAppRange(
    end: number,
    safePoint: boolean,
    finishCurrentChunk = end === appBytes!.length,
  ) {
    const value = appBytes!
    let output: Uint8Array
    if (finishCurrentChunk) {
      output =
        appOffset === 0 && end === value.length
          ? value
          : value.subarray(appOffset, end)
      appOffset = end
    } else if (end - appOffset > value.length - end) {
      // Mid-chunk split with a smaller retained tail: copy the retained bytes
      // into a fresh buffer and emit the larger prefix zero-copy.
      output = value.subarray(appOffset, end)
      appBytes = copyBytes(value, end)
      if (documentCloseIndex !== undefined && documentCloseIndex >= 0) {
        documentCloseIndex =
          documentCloseIndex >= end ? documentCloseIndex - end : undefined
      }
      appOffset = 0
    } else {
      output = copyBytes(value, appOffset, end)
      appOffset = end
    }
    if (output.length > 0) {
      insertionBoundary = safePoint
    }
    if (finishCurrentChunk) {
      finishAppChunk()
    }
    return enqueueAppBytes(output)
  }

  function loadNextAppStringChunk() {
    const value = appString!
    const encoded = encodeStringSource(value, appStringOffset)
    appStringOffset += encoded.read
    appBytes = encoded.bytes
    appOffset = 0
    if (appStringOffset === value.length) {
      appString = undefined
    }
  }

  function getSafePointMatcher() {
    return (safePointMatcher ??= {
      pattern: SCRIPT_CLOSE_BYTES,
      anchorIndex: SCRIPT_CLOSE_ANCHOR_INDEX,
      anchorNeedle: SCRIPT_CLOSE_ANCHOR_NEEDLE,
      matched: 0,
    })
  }

  function enterPassThrough() {
    applicationPhase = ApplicationPhase.PassThrough
    stopHydrationOutputListener?.()
    stopHydrationOutputListener = undefined
  }

  function processUntilBarrier() {
    const value = appBytes!
    if (!hydrationScripts.isInitialTaken()) {
      // The rendered boundary can only exist after the initial script take,
      // so earlier renderer bytes pass through without scanning. For renderers
      // that flush pre-<Scripts> chunks before <Scripts> executes (such as
      // Solid and Vue), this skips barrier scanning on those chunks and
      // prevents barrier-lookalike bytes in earlier content from lifting the
      // barrier early. Renderers like React Fizz execute <Scripts> during shell
      // rendering before flushing byte 0, so scanning starts on the first chunk
      // there.
      return emitAppRange(value.length, false)
    }
    const matchEnd = advanceByteMatcher(
      (barrierMatcher ??= {
        pattern: HYDRATION_SCRIPT_BOUNDARY_BYTES,
        anchorIndex: HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
        anchorNeedle: HYDRATION_SCRIPT_BOUNDARY_ANCHOR_NEEDLE,
        matched: 0,
      }),
      value,
      appOffset,
    )
    if (matchEnd === undefined) {
      return emitAppRange(value.length, false)
    }

    applicationPhase = ApplicationPhase.Merge
    hydrationScripts.liftBarrier()
    if (hydrationOutput!.state === HydrationScriptOutputState.Waiting) {
      // Yield one microtask even when the barrier sits at the end of a chunk so
      // barrier-released hydration scripts and the consumer's next read settle
      // before an eager background pull advances the renderer stream.
      yieldAfterBarrier = true
    }
    return emitAppRange(matchEnd, true)
  }

  // Advance past a canonical close that ends `consumed` bytes into the current
  // chunk and hold it until the transform completes.
  function enterHeldClose(consumed: number, prefix: Uint8Array | undefined) {
    appOffset = consumed
    documentCloseIndex = undefined
    applicationPhase = ApplicationPhase.HeldClose
    if (safePointMatcher) {
      // The removed close breaks byte continuity with later renderer bytes.
      safePointMatcher.matched = 0
    }
    insertionBoundary = true
    if (appOffset === appBytes!.length) {
      finishAppChunk()
    }
    return prefix ? enqueueAppBytes(prefix) : false
  }

  function holdDocumentClose(matchStart: number) {
    const value = appBytes!
    const consumed = matchStart + DOCUMENT_CLOSE_BYTES.length
    if (matchStart === appOffset) {
      return enterHeldClose(consumed, undefined)
    }
    if (consumed === value.length) {
      return enterHeldClose(consumed, value.subarray(appOffset, matchStart))
    }
    if (matchStart - appOffset > value.length - consumed) {
      const prefix = value.subarray(appOffset, matchStart)
      appBytes = copyBytes(value, consumed)
      return enterHeldClose(0, prefix)
    }
    return enterHeldClose(consumed, copyBytes(value, appOffset, matchStart))
  }

  // Called only when `useScriptCloseSafePoints` is enabled and a hydration
  // script is actually queued (`Ready`), so waiting chunks never scan their
  // interior or split mid-chunk for `</script>`.
  function processUntilSafePoint(endIndex: number) {
    if (endIndex === appOffset) {
      return false
    }
    const matchEnd = advanceByteMatcher(
      getSafePointMatcher(),
      appBytes!,
      appOffset,
      endIndex,
    )
    if (matchEnd === undefined) {
      return false
    }
    return emitAppRange(matchEnd, true)
  }

  function processCloseCarry() {
    const value = appBytes!
    const carry = closeCarry!
    const carryLength = carry.length
    const remaining = value.length - appOffset
    const headLength = Math.min(remaining, DOCUMENT_CLOSE_BYTES.length - 1)
    const combined = new Uint8Array(carryLength + headLength)
    combined.set(carry)
    combined.set(value.subarray(appOffset, appOffset + headLength), carryLength)

    // Because headLength < DOCUMENT_CLOSE_BYTES.length, any complete match in
    // combined must start inside the carried prefix (matchStart < carryLength).
    const matchStart = findExactBytes(
      combined,
      DOCUMENT_CLOSE_BYTES,
      0,
      DOCUMENT_CLOSE_ANCHOR_INDEX,
      combined.length,
      DOCUMENT_CLOSE_ANCHOR_NEEDLE,
    )
    if (matchStart >= 0) {
      closeCarry = undefined
      closeCarryAtRecordEnd = false
      return enterHeldClose(
        appOffset + matchStart + DOCUMENT_CLOSE_BYTES.length - carryLength,
        matchStart === 0 ? undefined : combined.subarray(0, matchStart),
      )
    }

    const partial = getExactBytesPrefixAtEnd(combined, DOCUMENT_CLOSE_BYTES)
    if (partial !== undefined && partial < carryLength) {
      // A candidate starting inside carry still spans to the end of combined,
      // which only happens when all remaining bytes of `value` were consumed.
      closeCarry = partial === 0 ? combined : copyBytes(combined, partial)
      closeCarryAtRecordEnd = appString === undefined
      finishAppChunk()
      if (partial === 0) {
        // Carry-only chunk: no bytes emitted, preserve insertionBoundary.
        return false
      }
      if (
        useScriptCloseSafePoints &&
        hydrationOutput!.state !== HydrationScriptOutputState.Done
      ) {
        advanceScriptCloseTail(getSafePointMatcher(), combined, 0, partial)
      }
      insertionBoundary = false
      return enqueueAppBytes(combined.subarray(0, partial))
    }

    // No candidate starting inside carry can complete `</body></html>`, so
    // flush only the carried prefix and leave `value` intact for the main scan.
    const atRecordEnd = closeCarryAtRecordEnd
    closeCarry = undefined
    closeCarryAtRecordEnd = false
    if (
      useScriptCloseSafePoints &&
      hydrationOutput!.state !== HydrationScriptOutputState.Done
    ) {
      advanceScriptCloseTail(getSafePointMatcher(), carry, 0, carryLength)
    }
    insertionBoundary = useRecordEndSafePoints && atRecordEnd
    return enqueueAppBytes(carry)
  }

  function processUntilDocumentClose() {
    const value = appBytes!

    if (closeCarry) {
      return processCloseCarry()
    }

    // Safe points only advance within this chunk, so keep its close or miss.
    const matchStart = (documentCloseIndex ??= findExactBytes(
      value,
      DOCUMENT_CLOSE_BYTES,
      appOffset,
      DOCUMENT_CLOSE_ANCHOR_INDEX,
      value.length,
      DOCUMENT_CLOSE_ANCHOR_NEEDLE,
    ))
    const hydrationState = hydrationOutput!.state
    const readyForScriptClose =
      useScriptCloseSafePoints &&
      hydrationState === HydrationScriptOutputState.Ready

    if (matchStart >= 0) {
      if (readyForScriptClose && processUntilSafePoint(matchStart)) {
        return true
      }
      return holdDocumentClose(matchStart)
    }

    const partial = getExactBytesPrefixAtEnd(
      value,
      DOCUMENT_CLOSE_BYTES,
      appOffset,
    )
    const safeEnd = partial ?? value.length
    if (readyForScriptClose && processUntilSafePoint(safeEnd)) {
      return true
    }
    const endedAtScriptClose =
      useScriptCloseSafePoints &&
      hydrationState === HydrationScriptOutputState.Waiting &&
      advanceScriptCloseTail(getSafePointMatcher(), value, appOffset, safeEnd)
    closeCarry = partial === undefined ? undefined : copyBytes(value, partial)
    closeCarryAtRecordEnd = partial !== undefined && appString === undefined
    return emitAppRange(safeEnd, endedAtScriptClose, true)
  }

  function processAppChunk() {
    if (appOffset >= appBytes!.length) {
      finishAppChunk()
      return false
    }
    if (applicationPhase === ApplicationPhase.BeforeBoundary) {
      return processUntilBarrier()
    }
    if (applicationPhase === ApplicationPhase.Merge) {
      return processUntilDocumentClose()
    }
    const value = appBytes!
    if (useScriptCloseSafePoints) {
      const hydrationState = hydrationOutput!.state
      if (hydrationState === HydrationScriptOutputState.Ready) {
        if (processUntilSafePoint(value.length)) {
          return true
        }
      } else if (hydrationState === HydrationScriptOutputState.Waiting) {
        const endedAtScriptClose = advanceScriptCloseTail(
          getSafePointMatcher(),
          value,
          appOffset,
          value.length,
        )
        return emitAppRange(value.length, endedAtScriptClose)
      }
    }

    return emitAppRange(value.length, false)
  }

  function terminate(kind: Termination, reason?: unknown) {
    if (terminal) {
      return
    }
    terminal = true
    waitingForReady = false

    detachReadiness?.()
    detachReadiness = undefined
    detachOnReadyResult?.()
    detachOnReadyResult = undefined
    stopHydrationOutputListener?.()
    stopHydrationOutputListener = undefined
    disarmLifecycle()

    settledAppRead = undefined
    appBytes = undefined
    documentCloseIndex = undefined
    appString = undefined
    closeCarry = undefined
    closeCarryAtRecordEnd = false
    wakePending = false
    resolveParkedPull()

    return finalizeSsrStream(
      kind,
      reason,
      controller,
      reader,
      serverSsr,
      onAbort,
    )
  }

  function onPrefetchFulfilled(
    result: ReadableStreamReadResult<AppStreamValue>,
  ) {
    appReadPending = false
    if (terminal) {
      return
    }
    try {
      if (result.done) {
        acceptAppRead(result)
      } else if (isEmptyAppValue(result.value)) {
        // Keep draining consecutive empty records iteratively only while a
        // consumer pull is waiting; idle prefetch stops after one empty read.
        if (pendingPullResolve) {
          startAppRead()
        }
        return
      } else {
        settledAppRead = result
      }
      if (pendingPullResolve) {
        finishParkedPull()
      }
    } catch (error) {
      handlePumpError(error)
    }
  }

  function onPrefetchRejected(error: unknown) {
    appReadPending = false
    if (!terminal) {
      handlePumpError(error)
    }
  }

  function startAppRead() {
    if (appReadPending || settledAppRead || terminal) {
      return
    }
    appReadPending = true
    void reader.read().then(onPrefetchFulfilled, onPrefetchRejected)
  }

  function acceptAppRead(result: ReadableStreamReadResult<AppStreamValue>) {
    if (result.done) {
      appDone = true
      insertionBoundary = closeCarry === undefined
      serverSsr.setRenderFinished()
      // Arm the serialization deadline after notifying render-finished
      // listeners so synchronous completion allocates no timer.
      hydrationScripts.startSerializationTimeout(
        opts?.timeoutMs ?? DEFAULT_SERIALIZATION_TIMEOUT_MS,
      )
      return
    }
    const value = result.value
    if (typeof value === 'string') {
      if (value.length === 0) {
        return
      }
      appString = value
      appStringOffset = 0
      loadNextAppStringChunk()
      return
    }
    if (value.byteLength === 0) {
      return
    }
    appBytes = value
    appOffset = 0
  }

  function onPassThroughRead(
    result: ReadableStreamReadResult<AppStreamValue>,
  ): Promise<void> | undefined {
    if (terminal) {
      return
    }
    try {
      if (result.done) {
        acceptAppRead(result)
        terminate('complete')
        return
      }
      const value = result.value
      if (isEmptyAppValue(value)) {
        const parked = parkPull()
        startAppRead()
        return parked
      }
      if (typeof value === 'string') {
        appString = value
        appStringOffset = 0
        loadNextAppStringChunk()
        return pullPassThrough()
      }
      controller.enqueue(value)
      return
    } catch (error) {
      handlePumpError(error)
      return
    }
  }

  // Pass-through forwards application records unchanged and only encodes
  // string records; it skips merge bookkeeping and avoids async wrapper frames.
  function pullPassThrough(): Promise<void> | undefined {
    try {
      for (;;) {
        if (closeCarry) {
          const carry = closeCarry
          closeCarry = undefined
          closeCarryAtRecordEnd = false
          if (enqueueAppBytes(carry)) {
            resolveParkedPull()
            return
          }
          continue
        }
        if (appBytes) {
          const remainder =
            appOffset === 0 ? appBytes : appBytes.subarray(appOffset)
          appBytes = undefined
          if (enqueueAppBytes(remainder)) {
            resolveParkedPull()
            return
          }
          continue
        }
        if (appString !== undefined) {
          loadNextAppStringChunk()
          continue
        }
        if (appDone) {
          terminate('complete')
          return
        }
        if (settledAppRead) {
          const settled = settledAppRead
          settledAppRead = undefined
          const value = settled.value
          if (typeof value === 'string') {
            appString = value
            appStringOffset = 0
            loadNextAppStringChunk()
            continue
          }
          controller.enqueue(value)
          resolveParkedPull()
          return
        }
        if (pendingPullResolve) {
          startAppRead()
          return
        }
        if (appReadPending) {
          // A merge-phase prefetch is still in flight; it wakes the pull.
          return parkPull()
        }
        return reader.read().then(onPassThroughRead, handlePumpError)
      }
    } catch (error) {
      handlePumpError(error)
      return
    }
  }

  function onDirectAppRead(
    result: ReadableStreamReadResult<AppStreamValue>,
  ): Promise<void> | undefined {
    if (terminal) {
      return
    }
    try {
      if (!result.done && isEmptyAppValue(result.value)) {
        const parked = parkPull()
        startAppRead()
        return parked
      }
      acceptAppRead(result)
      return pullMerge()
    } catch (error) {
      handlePumpError(error)
      return
    }
  }

  function pullMerge(): Promise<void> | undefined {
    const output = hydrationOutput!
    try {
      while (!terminal) {
        const hydrationState = output.state
        if (hydrationState === HydrationScriptOutputState.Active) {
          controller.enqueue(output.pullChunk())
          resolveParkedPull()
          return
        }
        if (
          applicationPhase !== ApplicationPhase.BeforeBoundary &&
          insertionBoundary &&
          hydrationState === HydrationScriptOutputState.Ready
        ) {
          controller.enqueue(output.pullChunk())
          if (!appDone && !appBytes && appString === undefined) {
            startAppRead()
          }
          resolveParkedPull()
          return
        }
        if (
          applicationPhase !== ApplicationPhase.HeldClose &&
          hydrationState === HydrationScriptOutputState.Done &&
          hydrationScripts.reserveFastPath(output)
        ) {
          enterPassThrough()
          return pullPassThrough()
        }
        if (appBytes) {
          if (processAppChunk()) {
            if (yieldAfterBarrier) {
              yieldAfterBarrier = false
              if (pendingPullResolve) {
                const resolve = pendingPullResolve
                pendingPullResolve = undefined
                queueMicrotask(resolve)
                return
              }
              return Promise.resolve().then(noop)
            }
            resolveParkedPull()
            return
          }
          continue
        }
        if (appString !== undefined) {
          loadNextAppStringChunk()
          continue
        }
        if (settledAppRead) {
          const settled = settledAppRead
          settledAppRead = undefined
          acceptAppRead(settled)
          continue
        }

        if (appDone) {
          if (applicationPhase === ApplicationPhase.BeforeBoundary) {
            // No <Scripts> boundary was rendered. The document is already
            // delivered, so emit the hydration sources after it instead of
            // failing the response.
            hydrationScripts.skipInitialTake()
            applicationPhase = ApplicationPhase.Merge
            insertionBoundary = true
            continue
          }
          if (closeCarry) {
            // A close prefix that never completed is ordinary content, exactly
            // like a document without a canonical close.
            const carry = closeCarry
            closeCarry = undefined
            closeCarryAtRecordEnd = false
            insertionBoundary = true
            if (enqueueAppBytes(carry)) {
              resolveParkedPull()
              return
            }
            continue
          }
          if (hydrationState === HydrationScriptOutputState.Waiting) {
            return pendingPullResolve ? undefined : parkPull()
          }
          if (applicationPhase === ApplicationPhase.HeldClose) {
            controller.enqueue(DOCUMENT_CLOSE_BYTES.slice())
            terminate('complete')
            return
          }
          terminate('complete')
          return
        }

        const scriptsCanInterruptRead =
          applicationPhase !== ApplicationPhase.BeforeBoundary &&
          insertionBoundary &&
          hydrationState !== HydrationScriptOutputState.Done
        if (pendingPullResolve) {
          startAppRead()
          return
        }
        if (!scriptsCanInterruptRead && !appReadPending) {
          return reader.read().then(onDirectAppRead, handlePumpError)
        }

        // Install pendingPullResolve before startAppRead() so a synchronous
        // upstream pull that flips hydration to Ready cannot lose its wake.
        const parked = parkPull()
        startAppRead()
        return parked
      }
    } catch (error) {
      handlePumpError(error)
    }
    return
  }

  function handlePumpError(error: unknown) {
    if (terminal) {
      return
    }
    console.error('Error processing appStream:', error)
    terminate('failure', error)
  }

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
    pull() {
      if (waitingForReady) {
        return parkPull()
      }
      return applicationPhase === ApplicationPhase.PassThrough
        ? pullPassThrough()
        : pullMerge()
    },
    cancel(reason) {
      return terminate('cancel', reason)
    },
  })

  if (hydrationOutput) {
    stopHydrationOutputListener = hydrationOutput.subscribe(() => {
      if (hydrationOutput.state === HydrationScriptOutputState.Failed) {
        terminate('failure', hydrationOutput.error)
        return
      }
      if (!waitingForReady && pendingPullResolve && !wakePending) {
        wakePending = true
        queueMicrotask(onHydrationWake)
      }
    })
  }
  disarmLifecycle = armStreamLifecycle(
    serverSsr,
    opts,
    () => terminal,
    terminate,
  )
  if (ready !== undefined) {
    if (terminal) {
      suppressReadyRejection(ready)
    } else {
      detachReadiness = observeReadiness(
        ready,
        reader,
        () => {
          detachReadiness = undefined
          if (terminal) {
            return
          }
          waitingForReady = false
          if (onReady) {
            try {
              const result: unknown = onReady()
              if (isPromise(result)) {
                if (terminal) {
                  suppressReadyRejection(result)
                } else {
                  detachOnReadyResult = observeAsyncCallbackRejection(
                    result,
                    (error) => {
                      detachOnReadyResult = undefined
                      if (!terminal) {
                        terminate('failure', error)
                      }
                    },
                  )
                }
              }
            } catch (error) {
              if (!terminal) {
                terminate('failure', error)
              }
              return
            }
          }
          if (terminal) {
            return
          }
          finishParkedPull()
        },
        (error) => {
          detachReadiness = undefined
          if (!terminal) {
            terminate('failure', error)
          }
        },
      )
    }
  }

  return stream
}
