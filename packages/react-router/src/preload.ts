import { _preloadRouteCode, preloadWarning } from '@tanstack/router-core'
import { bindTrigger, sameTrigger } from '@tanstack/router-core/triggers'
import type {
  AnyRoute,
  AnyRouter,
  ParsedLocation,
  PreloadTrigger,
} from '@tanstack/router-core'
import type { Trigger, TriggerEventName } from '@tanstack/router-core/triggers'

/** @experimental Schedule code warming separately from full route preloading. */
export interface PreloadPlan {
  /** @experimental Import the matched modules without executing loaders. */
  code?: Trigger | false
  /** @experimental Run a full route preload, including missing code. */
  data?: Trigger | false
}

/** @experimental Replace the router plan, inheriting only targets marked `default`. */
export type LinkPreloadPlan = {
  [K in keyof PreloadPlan]?: PreloadPlan[K] | 'default'
}

declare module '@tanstack/router-core' {
  interface PreloadExtensions {
    /** @experimental */
    link: Trigger | LinkPreloadPlan
    /** @experimental */
    router: Trigger | PreloadPlan
  }
}

type Binding = {
  trigger: Trigger
  data: boolean
  controller?: AbortController
  handlers?: Partial<
    Record<TriggerEventName, (event: { pointerType?: string }) => void>
  >
}

export type PreloadRef = {
  current: Element | null
  preload?: (trigger?: PreloadTrigger) => void
  bindings?: Array<Binding>
  pending?: Set<() => void>
  element?: Element
  location?: () => ParsedLocation
}

export function reportPreloadError(error: unknown) {
  console.warn(error)
  if (process.env.NODE_ENV !== 'production') {
    console.warn(preloadWarning)
  }
}

type Target = LinkPreloadPlan['data']

function sameTarget(a: Target, b: Target) {
  return (
    a === b ||
    (typeof a === 'object' && typeof b === 'object' && sameTrigger(a, b))
  )
}

type Setting = Trigger | LinkPreloadPlan | string | false | undefined

export function samePlan(a: Setting, b: Setting) {
  if (typeof a !== 'object' || typeof b !== 'object') {
    return false
  }
  if ('_trigger' in a) {
    return '_trigger' in b && sameTrigger(a, b)
  }
  return (
    !('_trigger' in b) &&
    sameTarget(a.code, b.code) &&
    sameTarget(a.data, b.data)
  )
}

// A full preload already brings the code, so data wins for an equal leaf.
export function resolvePlan(
  plan: Trigger | LinkPreloadPlan,
  defaults: AnyRouter['options']['defaultPreload'],
) {
  const inherited = typeof defaults === 'object' && !('_trigger' in defaults)
  const { data, code }: LinkPreloadPlan =
    '_trigger' in plan ? { data: plan } : plan
  const full =
    data === 'default' ? (inherited ? defaults.data : defaults) : data
  const bindings: Array<Binding> = []
  function add(trigger: Trigger | undefined | false, data: boolean) {
    if (trigger) {
      if ('triggers' in trigger) {
        trigger.triggers.forEach((child) => add(child, data))
      } else if (!bindings.some((b) => sameTrigger(b.trigger, trigger))) {
        bindings.push({ trigger, data })
      }
    }
  }
  add(typeof full === 'object' && full, true)
  add(code === 'default' ? inherited && defaults.code : code, false)
  return { bindings, legacy: typeof full === 'string' && full }
}

export function stopPreload(ref: PreloadRef) {
  ref.bindings?.forEach((b) => b.controller?.abort())
  ref.bindings = undefined
}

export function commitPlan(
  ref: PreloadRef,
  bindings: Array<Binding>,
  router: AnyRouter,
  location: () => ParsedLocation,
) {
  const element = ref.current
  if (ref.element !== element) {
    stopPreload(ref)
  }
  if (!element) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        'Forward the Link ref to the element to enable preload triggers.',
      )
    }
    return
  }
  if (ref.bindings === bindings) {
    return
  }
  ref.element = element
  ref.location = location
  const previous = ref.bindings
  ref.bindings = bindings
  for (let i = 0; i < bindings.length; i++) {
    const binding = bindings[i]!
    const existing = previous?.find(
      (b) => b.data === binding.data && sameTrigger(b.trigger, binding.trigger),
    )
    if (existing) {
      bindings[i] = existing
      continue
    }
    const controller = new AbortController()
    binding.controller = controller
    const warm = async (batch?: Map<AnyRoute, Promise<boolean>>) => {
      try {
        if (
          (await _preloadRouteCode(router, ref.location!(), batch)) &&
          !controller.signal.aborted
        ) {
          for (const b of ref.bindings!) {
            if (!b.data) {
              b.controller?.abort()
            }
          }
        }
      } catch (error) {
        reportPreloadError(error)
      }
    }
    bindTrigger(binding.trigger, {
      owner: router,
      pending: (ref.pending ??= new Set()),
      element,
      signal: controller.signal,
      fire: binding.data ? (factory) => ref.preload!(factory) : () => warm(),
      batch: binding.data ? undefined : warm,
      on(name, handler) {
        binding.handlers ??= {}
        binding.handlers[name] = handler
      },
    })
  }
  previous?.forEach((old) => {
    if (!bindings.includes(old)) {
      old.controller?.abort()
    }
  })
}
