import { isServer } from '@tanstack/router-core/isServer'
import { preloadWarning } from '@tanstack/router-core'
import type {
  AnyRoute,
  AnyRouter,
  NavigateOptions,
  PreloadableObj,
} from '@tanstack/router-core'

type Factory<T extends Array<unknown> = []> = (...args: T) => TriggerLeaf

declare module '@tanstack/router-core' {
  interface RouterOptionsExtensions {
    /** Initial default for Links imported from @tanstack/react-router/future only. */
    defaultPreloadPlan?: LinkPlan | false
  }
}

/** @experimental Host events that can be composed before mounting. */
type TriggerEventName =
  | 'onPointerEnter'
  | 'onPointerLeave'
  | 'onFocus'
  | 'onBlur'
  | 'onTouchStart'

type Handler = (event: { pointerType?: string }) => void
type HostEvent = {
  pointerType?: string
  defaultPrevented: boolean
}
type HostHandler = (event: HostEvent) => void
type Batch = Map<AnyRoute, Promise<boolean>>

/** @experimental A single subscription, disposed by aborting its signal. */
export type TriggerContext = {
  element: Element
  fire: () => void
  signal: AbortSignal
}

type BindingContext = Omit<TriggerContext, 'fire'> & {
  fire: (batch?: Batch) => void
  on: (name: TriggerEventName, handler: Handler) => void
  owner: AnyRouter
  ref: PreloadRef
  pending: Set<() => void>
}

type Cleanup = void | (() => void)
type Events = ReadonlyArray<TriggerEventName>

/** @experimental One independently disposable binding. */
type Subscription = {
  readonly open: typeof openSubscription
  readonly options: unknown
  readonly events?: Events
  readonly bind: (context: BindingContext, options: any) => Cleanup
  readonly equal?: (a: any, b: any) => boolean
}

type TriggerLeaf =
  | Subscription
  | {
      readonly bind?: never
      readonly open?: never
      readonly equal?: never
      readonly events: Events
      readonly options: number
    }

/** @experimental A description, not a live subscription. */
export type Trigger =
  | TriggerLeaf
  | { readonly triggers: ReadonlyArray<Trigger> }

const serverTrigger: TriggerLeaf = /* @__PURE__ */ Object.freeze({
  events: [],
  options: 0,
})

function shallowEqual(a: any, b: any) {
  if (Object.is(a, b)) {
    return true
  }
  if (!a || !b) {
    return false
  }
  const proto = Object.getPrototypeOf(a)
  if (
    (proto !== null && proto !== Object.prototype) ||
    Object.getPrototypeOf(b) !== proto
  ) {
    return false
  }
  const keys = Reflect.ownKeys(a)
  return (
    keys.length === Reflect.ownKeys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  )
}

/** @experimental Compare individual subscriptions in an already traversed group. */
function sameLeaf(a: TriggerLeaf, b: TriggerLeaf) {
  return (
    a === b ||
    (a.bind === b.bind &&
      a.events === b.events &&
      (a.equal ?? Object.is)(a.options, b.options))
  )
}

function bindLeaf(trigger: Subscription, context: BindingContext) {
  const { signal } = context
  if (!signal.aborted) {
    onAbort(signal, trigger.bind(context, trigger.options))
  }
}

/** @experimental A synchronous fire can dispose a binding before setup returns. */
function onAbort(signal: AbortSignal, cleanup: Cleanup) {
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
  setup: (context: TriggerContext, ...args: T) => Cleanup,
): Factory<T>
export function createTrigger(
  setup: (context: TriggerContext, options: any) => Cleanup,
) {
  if (isServer ?? typeof window === 'undefined') {
    return (() => serverTrigger) as Factory
  }
  const bind = (
    { element, signal, fire, ref }: BindingContext,
    options: unknown,
  ) =>
    setup(
      {
        element,
        signal,
        fire() {
          if (signal.aborted) {
            return
          }
          if (ref.destination) {
            fire()
          } else {
            // A ref can emit before layout. Recheck the originating signal
            // after reconciliation, including for nested visibility triggers.
            ;(ref.queued ??= queueEmissions(ref)).pending.push(() => {
              if (!signal.aborted) {
                fire()
              }
            })
          }
        },
      },
      options,
    )
  const empty: TriggerLeaf = {
    open: openSubscription,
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

function queueEmissions(ref: PreloadRef) {
  const pending: Array<() => void> = []
  return {
    pending,
    flush() {
      ref.queued = undefined
      for (const emit of pending) {
        emit()
      }
    },
  }
}

/** @experimental Forward every emission from any child. */
export function any(...triggers: Array<Trigger>): Trigger {
  return { triggers }
}

// A handled click cancels pending waits, not their subscriptions.
function trackWait({ pending, signal }: BindingContext, cancel: () => void) {
  pending.add(cancel)
  onAbort(signal, () => {
    pending.delete(cancel)
    cancel()
  })
}

type Timer = { t?: ReturnType<typeof setTimeout>; preload?: () => void }

function startDwell(state: Timer, delay: number) {
  state.t ??= setTimeout(() => {
    state.t = undefined
    state.preload!()
  }, delay)
}

/** @experimental Cancel a scheduled dwell without disposing the binding. */
function cancelDwell(state: Timer) {
  clearTimeout(state.t)
  state.t = undefined
}

function dwell(context: BindingContext, delay: number) {
  const fire = () => context.fire()
  const state = { preload: fire }
  const cancel = () => cancelDwell(state)
  if (delay) {
    trackWait(context, cancel)
  }
  return { enter: delay ? () => startDwell(state, delay) : fire, cancel }
}

function dispatchEvent(
  state: Timer,
  delay: number,
  name: TriggerEventName,
  event: { pointerType?: string },
) {
  if (name === 'onTouchStart') {
    state.preload!()
  } else if (event.pointerType !== 'touch') {
    if (name === 'onBlur' || name === 'onPointerLeave') {
      cancelDwell(state)
    } else if (delay) {
      startDwell(state, delay)
    } else {
      state.preload!()
    }
  }
}

type EventTrigger = Factory<[options?: { delay?: number }]>

function eventTrigger(...events: Array<TriggerEventName>): EventTrigger {
  if (isServer ?? typeof window === 'undefined') {
    return (() => serverTrigger) as EventTrigger
  }
  const immediate = { events, options: 0 }
  return (options) =>
    options?.delay ? { events, options: options.delay } : immediate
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
  open: openSubscription,
  bind: ({ fire }) => {
    fire()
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
        fire()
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
  return { open: openSubscription, bind: bindMedia, options: query }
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
  const owner = context.owner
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
            item.fire(cache)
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
  open: openSubscription,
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
function observe(
  element: Element,
  rootMargin: string,
  enter: () => void,
  leave: () => void,
) {
  if (typeof IntersectionObserver === 'function') {
    let active = true
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!active) {
            break
          }
          if (entry.isIntersecting) {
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
  const { enter, cancel } = dwell(context, options.delay)
  return observe(context.element, options.rootMargin, enter, cancel)
}

const defaultVisible: TriggerLeaf = {
  open: openSubscription,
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

function bindWhileVisible(context: BindingContext, child: TriggerLeaf) {
  if (!child.bind) {
    let visible = false
    const timer = { preload: () => context.fire() }
    const cancel = () => cancelDwell(timer)
    if (child.options) {
      trackWait(context, cancel)
    }
    for (const name of child.events) {
      context.on(name, (event) => {
        if (visible) {
          dispatchEvent(timer, child.options, name, event)
        }
      })
    }
    return observe(
      context.element,
      '0px',
      () => {
        visible = true
      },
      () => {
        visible = false
        cancel()
      },
    )
  }
  let active: AbortController | undefined
  let handlers: Partial<Record<TriggerEventName, Handler>> | undefined
  for (const name of child.events ?? []) {
    context.on(name, (event) => handlers?.[name]?.(event))
  }
  const stop = () => {
    active?.abort()
    active = undefined
    handlers = undefined
  }
  return observe(
    context.element,
    '0px',
    () => {
      if (!active && !context.signal.aborted) {
        active = new AbortController()
        try {
          bindLeaf(child, {
            ...context,
            signal: active.signal,
            on(name, handler) {
              ;(handlers ??= {})[name] = handler
            },
          })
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
export function whileVisible(trigger: Trigger): Trigger {
  if (isServer ?? typeof window === 'undefined') {
    return serverTrigger
  }
  // Gate each leaf separately so changing a sibling keeps an ongoing dwell.
  if ('triggers' in trigger) {
    return { triggers: trigger.triggers.map(whileVisible) }
  }
  return {
    open: openSubscription,
    bind: bindWhileVisible,
    options: trigger,
    events: trigger.events,
    equal: sameLeaf,
  }
}

type Step = {
  trigger: TriggerLeaf
  run: (binding: Binding, batch?: Batch) => void
}

type Binding = Timer & {
  step: Step
  router: AnyRouter
  ref: PreloadRef
  dispose?: (binding: Binding) => void
} & Partial<Record<TriggerEventName, Handler>>

function runEvent(this: Binding) {
  this.step.run(this)
}

// Only non-event factories retain subscription setup and abort handling.
function openSubscription(
  this: Subscription,
  binding: Binding,
  element: Element,
) {
  const { ref, router } = binding
  const controller = new AbortController()
  binding.dispose = () => controller.abort()
  bindLeaf(this, {
    owner: router,
    ref,
    pending: (ref.pending ??= new Set()),
    element,
    signal: controller.signal,
    fire(batch) {
      if (binding.dispose && ref.destination) {
        binding.step.run(binding, batch)
      }
    },
    on(name, handler) {
      binding[name] = handler
    },
  })
}

function retire(binding: Binding) {
  const dispose = binding.dispose
  binding.dispose = undefined
  dispose?.(binding)
}

function reportPreloadError(error: unknown) {
  console.warn(error)
  if (process.env.NODE_ENV !== 'production') {
    console.warn(preloadWarning)
  }
  return false
}

function preloadData({ router, ref }: Binding) {
  router.preloadRoute(ref.destination!).catch(reportPreloadError)
}

async function warmCode(binding: Binding, batch?: Batch) {
  const { router, ref } = binding
  try {
    const location = router.buildLocation(ref.destination!)
    const [routes] = router.getMatchedRoutes(location.pathname)
    if ((await warm(routes[routes.length - 1]!)) && binding.dispose) {
      for (const other of ref.bindings!) {
        if (other.step.run === warmCode) {
          retire(other)
        }
      }
    }
  } catch (error) {
    reportPreloadError(error)
  }

  // Reuse each branch only within this idle wakeup, never across routers.
  function warm(route: AnyRoute): Promise<boolean> {
    let promise = batch?.get(route)
    if (!promise) {
      promise = warmMatch(route)
      if (batch) {
        promise = promise.catch(reportPreloadError)
        batch.set(route, promise)
      }
    }
    return promise
  }

  async function warmMatch(route: AnyRoute) {
    const options = route.options
    const loader = options.loader
    const handler = typeof loader === 'function' ? loader : loader?.handler
    const importer = (
      handler as { _tsrImport?: () => Promise<unknown> } | undefined
    )?._tsrImport
    const [parentReady] = await Promise.all([
      route.parentRoute ? warm(route.parentRoute) : true,
      router.loadRouteChunk(route),
      importer?.(),
    ])
    // Lazy components retain their preload hook on failure. Don't retire a
    // wait after an unconfirmed import or an HMR replacement.
    return (
      parentReady &&
      route.options === options &&
      options.loader === loader &&
      !(options.component as PreloadableObj | undefined)?.preload &&
      !(options.pendingComponent as PreloadableObj | undefined)?.preload
    )
  }
}

/** @experimental Link adapter state, retained only while mounted. */
export type PreloadRef = {
  current: Element | null
  bindings?: Array<Binding>
  earlyFocus?: HostEvent
  queued?: ReturnType<typeof queueEmissions>
  pending?: Set<() => void>
  destination?: NavigateOptions<AnyRouter, string, string>
} & Partial<Record<TriggerEventName, HostHandler>>

function listener(
  ref: PreloadRef,
  name: TriggerEventName,
  user?: HostHandler,
): HostHandler {
  const cancel = name === 'onBlur' || name === 'onPointerLeave'
  return (event) => {
    if (cancel || !event.defaultPrevented) {
      user?.(event)
    }
    if (event.defaultPrevented && !cancel) {
      return
    }
    if (name === 'onBlur') {
      ref.earlyFocus = undefined
    }
    if (!ref.destination && !cancel) {
      // Autofocus and descendant refs can focus a Link before layout. Only
      // layout may install subscriptions, never an event from a hidden Link.
      if (name === 'onFocus') {
        ref.earlyFocus = event
        queueMicrotask(() => {
          ref.earlyFocus = undefined
        })
      }
      return
    }
    dispatch(ref, name, event)
  }
}

function dispatch(ref: PreloadRef, name: TriggerEventName, event: HostEvent) {
  for (const binding of ref.bindings ?? []) {
    const { trigger } = binding.step
    if (trigger.bind) {
      binding[name]?.(event)
    } else if (binding.dispose && trigger.events.includes(name)) {
      dispatchEvent(binding, trigger.options, name, event)
    }
  }
}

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
  const steps: Array<Step> = []
  let events: Events | undefined
  function add(trigger: Trigger, run: Step['run']) {
    if ('triggers' in trigger) {
      for (const child of trigger.triggers) {
        add(child, run)
      }
    } else if (!steps.some((step) => sameLeaf(step.trigger, trigger))) {
      steps.push({ trigger, run })
      if (trigger.events) {
        events = events
          ? [...new Set([...events, ...trigger.events])]
          : trigger.events
      }
    }
  }
  // Data comes first so a shared trigger requests only the full preload.
  if (plan.data) {
    add(plan.data, preloadData)
  }
  if (plan.code) {
    add(plan.code, warmCode)
  }
  return steps.length ? new LinkPlan(steps, events ?? []) : false
}

export type { LinkPlan }

class LinkPlan {
  private readonly steps: ReadonlyArray<Step>
  private readonly events: Events

  constructor(steps: ReadonlyArray<Step>, events: Events) {
    this.steps = steps
    this.events = events
  }

  equals(other: LinkPlan) {
    return (
      this.steps.length === other.steps.length &&
      this.steps.every(({ trigger, run }, i) => {
        const step = other.steps[i]!
        return step.run === run && sameLeaf(trigger, step.trigger)
      })
    )
  }

  stop(this: void, ref: PreloadRef) {
    ref.bindings?.forEach(retire)
    ref.bindings = undefined
  }

  cancel(ref: PreloadRef) {
    ref.earlyFocus = undefined
    ref.pending?.forEach((stop) => stop())
    ref.bindings?.forEach((binding) => {
      if (binding.t !== undefined) {
        cancelDwell(binding)
      }
    })
  }

  listen(
    ref: PreloadRef,
    props: Partial<Record<TriggerEventName, HostHandler>>,
  ) {
    for (const name of this.events) {
      const user = props[name]
      props[name] = user
        ? listener(ref, name, user)
        : (ref[name] ??= listener(ref, name))
    }
  }

  commit(ref: PreloadRef, router: AnyRouter) {
    const element = ref.current
    if (!element) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          'Forward the Link ref to the element to enable preload triggers.',
        )
      }
      return
    }
    const previous = ref.bindings
    const bindings: Array<Binding> = []
    ref.bindings = bindings
    try {
      // Dispose obsolete subscriptions first: a replacement can use the same
      // element-keyed registration as the subscription it's replacing.
      previous?.forEach((old) => {
        if (
          !this.steps.some(
            (step) =>
              step.run === old.step.run &&
              sameLeaf(step.trigger, old.step.trigger),
          )
        ) {
          retire(old)
        }
      })
      for (const step of this.steps) {
        const { trigger, run } = step
        const existing = previous?.find(
          (b) => b.step.run === run && sameLeaf(b.step.trigger, trigger),
        )
        const binding: Binding = existing ?? { step, router, ref }
        bindings.push(binding)
        if (existing) {
          continue
        }
        // React already owns the event listeners. Direct event leaves only
        // need a timer; custom subscriptions and nested groups need a signal.
        if (trigger.open) {
          trigger.open(binding, element)
        } else {
          binding.preload = runEvent
          binding.dispose = cancelDwell
        }
      }
      ref.queued?.flush()
      if (ref.earlyFocus) {
        const event = ref.earlyFocus
        ref.earlyFocus = undefined
        dispatch(ref, 'onFocus', event)
      }
    } catch (error) {
      this.stop(ref)
      previous?.forEach(retire)
      throw error
    }
  }
}
