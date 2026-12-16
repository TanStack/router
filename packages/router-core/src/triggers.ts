import { isServer } from '@tanstack/router-core/isServer'
import { reportPreloadError } from './link'
import { _preloadRouteCode } from './preloadRouteCode'
import { isPlainObject } from './utils'
import type { AnyRoute } from './route'
import type { AnyRouter } from './router'

declare const factoryIdentity: unique symbol

/** @experimental Opaque identity of the factory that started a Link preload. */
export type PreloadTrigger = { readonly [factoryIdentity]: true }

type Factory<T extends Array<unknown> = []> = PreloadTrigger &
  ((...args: T) => TriggerLeaf)

/** @experimental Host events that can be composed before mounting. */
export type TriggerEventName =
  | 'onPointerEnter'
  | 'onPointerLeave'
  | 'onFocus'
  | 'onBlur'
  | 'onTouchStart'

type Handler = (event: { pointerType?: string }) => void
type Batch = Map<AnyRoute, Promise<boolean>>

/** @experimental A single subscription, disposed by aborting its signal. */
export type TriggerContext = {
  element: Element
  fire: () => void
  signal: AbortSignal
  on?: (name: TriggerEventName, handler: Handler) => void
  owner?: object
  pending?: Set<() => void>
}

type HostContext = Omit<TriggerContext, 'fire'> & {
  fire: (factory: PreloadTrigger, batch?: Batch) => void
}
type BindingContext = HostContext & { on: NonNullable<TriggerContext['on']> }

type Cleanup = void | (() => void)
type Events = ReadonlyArray<TriggerEventName>

/** @experimental One independently disposable binding. */
export type TriggerLeaf = {
  readonly options: unknown
  readonly events?: Events
  readonly bind: (context: BindingContext, options: any) => Cleanup
  readonly equal?: (a: any, b: any) => boolean
}

/** @experimental Preserves each child's host and phase restrictions. */
export interface TriggerGroup<T extends ReadonlyArray<unknown>> {
  readonly triggers: T
}

/** @experimental A description, not a live subscription. */
export type Trigger = TriggerLeaf | TriggerGroup<ReadonlyArray<Trigger>>

// Factory references stay distinct, but SSR needs only one inert descriptor.
const serverTrigger: TriggerLeaf = /* @__PURE__ */ Object.freeze({
  bind: () => {},
  options: undefined,
})

function shallowEqual(a: any, b: any) {
  if (Object.is(a, b)) {
    return true
  }
  if (!isPlainObject(a) || !isPlainObject(b)) {
    return false
  }
  const keys = Reflect.ownKeys(a)
  return (
    keys.length === Reflect.ownKeys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  )
}

/** @experimental Compare individual subscriptions in an already traversed group. */
export function sameLeaf(a: TriggerLeaf, b: TriggerLeaf) {
  return (
    a === b ||
    (a.bind === b.bind && (a.equal ?? Object.is)(a.options, b.options))
  )
}

/** @experimental Compare binding identity and normalized options. */
export function sameTrigger(a: Trigger, b: Trigger): boolean {
  if ('triggers' in a || 'triggers' in b) {
    return (
      'triggers' in a &&
      'triggers' in b &&
      sameGroup(leaves(a.triggers), leaves(b.triggers))
    )
  }
  return sameLeaf(a, b)
}

/** @experimental Attach to a mounted element until the host aborts. */
export function bindTrigger(trigger: Trigger, context: HostContext): void {
  for (const child of leaves([trigger])) {
    bindNative(child, context)
  }
}

/** @experimental Hosts without synthetic events listen directly on the element. */
export function bindNative(trigger: TriggerLeaf, context: HostContext) {
  const { element, signal, on } = context
  bindLeaf(trigger, {
    ...context,
    on:
      on ??
      ((name, handler) => {
        element.addEventListener(
          name.slice(2).toLowerCase(),
          handler as EventListener,
          {
            signal,
            capture: name === 'onFocus' || name === 'onBlur',
          },
        )
      }),
  })
}

function bindLeaf(trigger: TriggerLeaf, context: BindingContext) {
  const { signal } = context
  if (!signal.aborted) {
    onAbort(signal, trigger.bind(context, trigger.options))
  }
}

/** @experimental A synchronous fire can dispose a binding before setup returns. */
export function onAbort(signal: AbortSignal, cleanup: Cleanup) {
  if (cleanup) {
    if (signal.aborted) {
      cleanup()
    } else {
      signal.addEventListener('abort', cleanup, { once: true })
    }
  }
}

/** @experimental Define once, then call with the setup function's options. */
export function createTrigger<T extends [] | [options?: unknown]>(
  setup: (
    context: Pick<TriggerContext, 'element' | 'signal' | 'fire'>,
    ...args: T
  ) => Cleanup,
): Factory<T>
export function createTrigger(
  setup: (context: TriggerContext, options: any) => Cleanup,
) {
  if (isServer ?? typeof window === 'undefined') {
    return (() => serverTrigger) as Factory
  }
  const bind = ({ element, signal, fire }: BindingContext, options: unknown) =>
    setup(
      {
        element,
        signal,
        fire() {
          if (!signal.aborted) {
            fire(factory)
          }
        },
      },
      options,
    )
  const empty: TriggerLeaf = {
    bind,
    options: undefined,
    equal: shallowEqual,
  }
  const factory = ((options?: unknown) =>
    options === undefined ? empty : { ...empty, options }) as Factory<
    [options?: unknown]
  >
  return factory
}

// Start strategies carry their own renderer and phase metadata. Never erase it
// to Trigger, or a mixed group could be passed to a Link.
type Composable =
  | TriggerLeaf
  | TriggerGroup<ReadonlyArray<Composable>>
  | {
      _t?: 'condition' | 'idle' | 'interaction' | 'media' | 'visible'
      _s?: unknown
    }

function leaves(
  triggers: ReadonlyArray<Trigger>,
  result: Array<TriggerLeaf> = [],
) {
  for (const child of triggers) {
    if ('triggers' in child) {
      leaves(child.triggers, result)
    } else if (!result.some((other) => sameLeaf(child, other))) {
      result.push(child)
    }
  }
  return result
}

function sameGroup(
  left: ReadonlyArray<TriggerLeaf>,
  right: ReadonlyArray<TriggerLeaf>,
) {
  return (
    left.length === right.length &&
    left.every((child, i) => sameLeaf(child, right[i]!))
  )
}

/** @experimental Forward every emission from any child. */
export function any<const T extends ReadonlyArray<Composable>>(
  ...triggers: T
): TriggerGroup<T> {
  return { triggers }
}

// A handled click cancels pending waits, not their subscriptions.
function trackWait({ pending, signal }: BindingContext, cancel: () => void) {
  pending?.add(cancel)
  onAbort(signal, () => {
    pending?.delete(cancel)
    cancel()
  })
}

type Timer = { t?: ReturnType<typeof setTimeout>; preload?: () => void }

/** @experimental The timer belongs to one binding, or to the Link ref for string strategies. */
export function startDwell(state: Timer, delay: number) {
  state.t ??= setTimeout(() => {
    state.t = undefined
    state.preload!()
  }, delay)
}

/** @experimental Cancel a scheduled dwell without disposing the binding. */
export function cancelDwell(state: Timer) {
  clearTimeout(state.t)
  state.t = undefined
}

function dwell(
  context: BindingContext,
  delay: number,
  factory: PreloadTrigger,
) {
  const fire = () => {
    if (!context.signal.aborted) {
      context.fire(factory)
    }
  }
  const state = { preload: fire }
  const cancel = () => cancelDwell(state)
  if (delay) {
    trackWait(context, cancel)
  }
  return { enter: delay ? () => startDwell(state, delay) : fire, cancel }
}

function bindEvents(
  context: BindingContext,
  delay: number,
  events: Events,
  factory: PreloadTrigger,
) {
  const { signal, on, fire } = context
  const { enter, cancel } = dwell(context, delay, factory)
  for (const name of events) {
    on(name, (event) => {
      if (signal.aborted) {
        return
      }
      if (name === 'onTouchStart') {
        fire(factory)
      } else if (event.pointerType === 'touch') {
        return
      } else if (name === 'onBlur' || name === 'onPointerLeave') {
        cancel()
      } else {
        enter()
      }
    })
  }
}

type EventTrigger = Factory<[options?: { delay?: number }]>

function eventTrigger(...events: Array<TriggerEventName>): EventTrigger {
  if (isServer ?? typeof window === 'undefined') {
    return (() => serverTrigger) as EventTrigger
  }
  const bind = (context: BindingContext, delay: number) =>
    bindEvents(context, delay, events, factory)
  const immediate: TriggerLeaf = {
    bind,
    events,
    options: 0,
  }
  const factory = ((options) =>
    options?.delay
      ? { ...immediate, options: options.delay }
      : immediate) as EventTrigger
  return factory
}

/** @experimental Hover by a non-touch pointer, optionally after a dwell. */
export const hover: EventTrigger = /* @__PURE__ */ eventTrigger(
  'onPointerEnter',
  'onPointerLeave',
)

/** @experimental Focus, cancelling any pending dwell on blur. */
export const focus: EventTrigger = /* @__PURE__ */ eventTrigger(
  'onFocus',
  'onBlur',
)

/** @experimental Touch start without a dwell. */
export const touchStart: Factory = /* @__PURE__ */ eventTrigger('onTouchStart')

/** @experimental Hover or focus with optional dwell, or immediate touch. */
export const intent: EventTrigger = /* @__PURE__ */ eventTrigger(
  'onPointerEnter',
  'onPointerLeave',
  'onFocus',
  'onBlur',
  'onTouchStart',
)

const mounted: TriggerLeaf = {
  bind: ({ fire }) => {
    fire(mount)
  },
  options: undefined,
}

/** @experimental Fire on client attachment. */
export const mount = (() => {
  return (isServer ?? typeof window === 'undefined') ? serverTrigger : mounted
}) as Factory

function bindMedia({ fire, signal }: BindingContext, query: string) {
  if (typeof matchMedia === 'function') {
    const list = matchMedia(query)
    if (typeof list.addEventListener !== 'function') {
      return
    }
    const check = () => {
      if (!signal.aborted && list.matches) {
        fire(media)
      }
    }
    list.addEventListener('change', check, { signal })
    check()
  }
}

/** @experimental Fire immediately if matching, and whenever the query starts matching. */
export const media = ((query: string) => {
  if (isServer ?? typeof window === 'undefined') {
    return serverTrigger
  }
  return { bind: bindMedia, options: query }
}) as Factory<[query: string]>

type IdleBatch = { id: number; pending: Set<BindingContext> }
let idleBatches: WeakMap<object, Map<number | undefined, IdleBatch>> | undefined

function bindIdle(context: BindingContext, timeout?: number): Cleanup {
  if (
    typeof requestIdleCallback !== 'function' ||
    typeof cancelIdleCallback !== 'function'
  ) {
    return
  }
  const owner = context.owner ?? context
  let batches = (idleBatches ??= new WeakMap()).get(owner)
  if (!batches) {
    idleBatches.set(owner, (batches = new Map()))
  }
  let current = batches.get(timeout)
  if (!current) {
    const pending: IdleBatch['pending'] = new Set()
    const id = requestIdleCallback(
      () => {
        if (pending.size) {
          batches.delete(timeout)
          const cache: Batch = new Map()
          for (const item of pending) {
            item.fire(idle, cache)
          }
          pending.clear()
        }
      },
      timeout === undefined ? undefined : { timeout },
    )
    batches.set(timeout, (current = { id, pending }))
  }
  const { pending, id } = current
  pending.add(context)
  trackWait(context, () => {
    if (
      pending.delete(context) &&
      !pending.size &&
      batches.get(timeout) === current
    ) {
      batches.delete(timeout)
      cancelIdleCallback(id)
    }
  })
}

const defaultIdle: TriggerLeaf = {
  bind: bindIdle,
  options: undefined,
}

/** @experimental One idle wakeup per owner and optional explicit timeout. */
export const idle = ((options?: IdleRequestOptions) => {
  if (isServer ?? typeof window === 'undefined') {
    return serverTrigger
  }
  const timeout = options?.timeout
  return timeout === undefined
    ? defaultIdle
    : { ...defaultIdle, options: timeout }
}) as Factory<[options?: IdleRequestOptions]>

/** @experimental Ignore queued entries from a disconnected observer. */
export function observe(
  element: Element,
  rootMargin: string,
  enter: () => void,
  leave: () => void,
) {
  if (typeof IntersectionObserver === 'function') {
    let active = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (active && entries.length) {
          const last = entries[entries.length - 1]!
          if (last.isIntersecting) {
            enter()
          } else {
            leave()
          }
        }
      },
      { rootMargin },
    )
    observer.observe(element)
    return () => {
      active = false
      observer.disconnect()
      leave()
    }
  }
  return
}

function bindVisible(
  context: BindingContext,
  options: { delay: number; rootMargin: string },
) {
  const { enter, cancel } = dwell(context, options.delay, visible)
  return observe(context.element, options.rootMargin, enter, cancel)
}

const defaultVisible: TriggerLeaf = {
  bind: bindVisible,
  options: { rootMargin: '0px', delay: 0 },
  equal: shallowEqual,
}

/** @experimental Enter the viewport, optionally with a margin and dwell. */
export const visible = ((options) => {
  if (isServer ?? typeof window === 'undefined') {
    return serverTrigger
  }
  if (!options) {
    return defaultVisible
  }
  const { rootMargin = '0px', delay = 0 } = options
  return { ...defaultVisible, options: { rootMargin, delay } }
}) as Factory<[options?: { rootMargin?: string; delay?: number }]>

function eventsFor(triggers: ReadonlyArray<TriggerLeaf>) {
  return new Set(triggers.flatMap((child) => child.events ?? []))
}

function bindWhileVisible(
  this: TriggerLeaf,
  context: BindingContext,
  children: ReadonlyArray<TriggerLeaf>,
) {
  let active: AbortController | undefined
  const handlers: Array<[TriggerEventName, Handler]> = []
  // The host composes handlers once, even when the child is rearmed.
  for (const name of this.events!) {
    context.on(name, (event) => {
      for (const [key, handler] of handlers) {
        if (key === name) {
          handler(event)
        }
      }
    })
  }
  const stop = () => {
    active?.abort()
    active = undefined
    handlers.length = 0
  }
  return observe(
    context.element,
    '0px',
    () => {
      if (!active && !context.signal.aborted) {
        active = new AbortController()
        // A synchronous child can abort this group and clear active.
        const childContext: BindingContext = {
          ...context,
          signal: active.signal,
          on: (name, handler) => handlers.push([name, handler]),
        }
        try {
          for (const child of children) {
            bindLeaf(child, childContext)
          }
        } catch (error) {
          stop()
          throw error
        }
      }
    },
    stop,
  )
}

/** @experimental Arm a child while visible, disposing and rearming on each exit/entry. */
export function whileVisible(trigger: Trigger): TriggerLeaf {
  if (isServer ?? typeof window === 'undefined') {
    return serverTrigger
  }
  const children = leaves([trigger])
  return {
    bind: bindWhileVisible,
    options: children,
    events: [...eventsFor(children)],
    equal: sameGroup,
  }
}

type Binding = {
  trigger: TriggerLeaf
  data: boolean
  controller: AbortController
} & Partial<Record<TriggerEventName, Handler>>

/** @experimental Link adapter state, retained only while mounted. */
export type PreloadRef = {
  current: Element | null
  bindings?: Array<Binding>
  plan?: LinkPlan
  pending?: Set<() => void>
  destination?: Parameters<AnyRouter['buildLocation']>[0]
}

export { reportPreloadError }

/** @experimental Schedule code warming separately from full route preloading. */
export interface PreloadPlan {
  /** Import the matched modules without executing loaders. */
  code?: Trigger | false
  /** Run a full route preload, loading code as needed. */
  data?: Trigger | false
}

/** @experimental Prepare a reusable Link plan without starting subscriptions. */
export function preloadPlan(plan: PreloadPlan): LinkPlan | false {
  if (isServer ?? typeof window === 'undefined') {
    return false
  }
  const { data, code } = plan
  // Equal leaves request only the full preload, which loads code as needed.
  const triggers = data ? leaves([data]) : []
  const full = triggers.length
  if (code) {
    leaves([code], triggers)
  }
  return triggers.length ? new LinkPlan(triggers, full) : false
}

export type { LinkPlan }

class LinkPlan {
  private readonly triggers: ReadonlyArray<TriggerLeaf>
  private readonly full: number
  private readonly events: ReadonlySet<TriggerEventName>

  constructor(triggers: ReadonlyArray<TriggerLeaf>, full: number) {
    this.triggers = triggers
    this.full = full
    this.events = eventsFor(triggers)
  }

  stop(ref: PreloadRef) {
    ref.bindings?.forEach((b) => b.controller.abort())
    ref.bindings = undefined
    ref.plan = undefined
  }

  listen(
    ref: PreloadRef,
    router: AnyRouter,
    destination: PreloadRef['destination'],
    on: (
      name: TriggerEventName,
      handler: (event: {
        currentTarget: Element
        pointerType?: string
      }) => void,
    ) => void,
  ) {
    for (const name of this.events) {
      on(name, (event) => {
        // React can autofocus a custom host before attaching its ref.
        this.commit(
          ref,
          router,
          destination,
          ref.current ?? event.currentTarget,
        )
        for (const binding of ref.bindings ?? []) {
          binding[name]?.(event)
        }
      })
    }
  }

  commit(
    ref: PreloadRef,
    router: AnyRouter,
    destination: PreloadRef['destination'],
    element = ref.current,
  ) {
    const { triggers, full } = this
    if (!element) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          'Forward the Link ref to the element to enable preload triggers.',
        )
      }
      return
    }
    ref.destination = destination
    if (ref.plan === this) {
      return
    }
    ref.plan = this
    const previous = ref.bindings
    const bindings: Array<Binding> = []
    ref.bindings = bindings
    try {
      for (const [i, trigger] of triggers.entries()) {
        const data = i < full
        const existing = previous?.find(
          (b) => b.data === data && sameLeaf(b.trigger, trigger),
        )
        if (existing) {
          bindings.push(existing)
          continue
        }
        const controller = new AbortController()
        const binding: Binding = { trigger, data, controller }
        bindings.push(binding)
        bindLeaf(trigger, {
          owner: router,
          pending: (ref.pending ??= new Set()),
          element,
          signal: controller.signal,
          async fire(factory, batch) {
            try {
              if (data) {
                await router.preloadRoute({ ...ref.destination, _pt: factory })
              } else if (
                (await _preloadRouteCode(
                  router,
                  router.buildLocation(ref.destination!),
                  batch,
                )) &&
                !controller.signal.aborted
              ) {
                for (const b of ref.bindings!) {
                  if (!b.data) {
                    b.controller.abort()
                  }
                }
              }
            } catch (error) {
              reportPreloadError(error)
            }
          },
          on(name, handler) {
            binding[name] = handler
          },
        })
      }
    } catch (error) {
      this.stop(ref)
      previous?.forEach((old) => old.controller.abort())
      throw error
    }
    previous?.forEach((old) => {
      if (!bindings.includes(old)) {
        old.controller.abort()
      }
    })
  }
}
