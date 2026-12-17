import { afterEach, expect, test, vi } from 'vitest'
import {
  any,
  bindNative,
  createTrigger,
  focus,
  hover,
  idle,
  intent,
  media,
  mount,
  sameLeaf,
  touchStart,
  visible,
  whileVisible,
} from '../src/triggers'
import type {
  TriggerLeaf,
  TriggerContext,
  TriggerEventName,
} from '../src/triggers'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function bind(trigger: TriggerLeaf, options?: Partial<TriggerContext>) {
  const controller = new AbortController()
  const element = document.createElement('a')
  const fire = vi.fn()
  bindNative(trigger, { element, fire, signal: controller.signal, ...options })
  return { element, fire, controller }
}

test('equivalence normalizes built-ins and compares custom records shallowly', () => {
  const setup = (
    _: TriggerContext,
    _options: { ms: number; ref?: object },
  ) => {}
  const after = createTrigger(setup)
  const ref = {}
  expect(sameLeaf(hover(), hover({ delay: 0 }))).toBe(true)
  expect(sameLeaf(visible(), visible({ rootMargin: '0px', delay: 0 }))).toBe(
    true,
  )
  expect(sameLeaf(whileVisible(idle()), whileVisible(idle()))).toBe(true)
  expect(
    sameLeaf(
      whileVisible(any(focus(), any(focus(), idle()))),
      whileVisible(any(focus(), idle())),
    ),
  ).toBe(true)
  expect(
    sameLeaf(whileVisible(idle()), whileVisible(idle({ timeout: 1 }))),
  ).toBe(false)
  expect(sameLeaf(after({ ms: 1, ref }), after({ ref, ms: 1 }))).toBe(true)
  expect(sameLeaf(after({ ms: 1 }), after({ ms: 2 }))).toBe(false)
  expect(sameLeaf(after({ ms: 1, ref }), after({ ms: 1, ref: {} }))).toBe(false)
  expect(sameLeaf(after({ ms: 1 }), createTrigger(setup)({ ms: 1 }))).toBe(
    false,
  )
})

test('aborting during synchronous setup cleans up and ignores stale emissions', () => {
  const controller = new AbortController()
  const cleanup = vi.fn()
  const fire = vi.fn(() => controller.abort())
  let late!: () => void
  const first = createTrigger((context) => {
    late = context.fire
    context.fire()
    return cleanup
  })
  bind(first(), { signal: controller.signal, fire })
  late()
  expect(fire).toHaveBeenCalledTimes(1)
  expect(cleanup).toHaveBeenCalledOnce()
})

test('a visible group deduplicates equivalent leaves and keeps emitting', () => {
  vi.useFakeTimers()
  const { notify } = mockVisibility()
  const { element, fire, controller } = bind(
    whileVisible(
      any(
        hover({ delay: 80 }),
        any(hover({ delay: 80 }), focus(), touchStart()),
      ),
    ),
  )
  notify(true)
  element.dispatchEvent(new Event('pointerenter'))
  element.dispatchEvent(new Event('focus'))
  expect(fire).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(80)
  expect(fire).toHaveBeenCalledTimes(2)
  element.dispatchEvent(new Event('touchstart'))
  controller.abort()
  element.dispatchEvent(new Event('focus'))
  expect(fire).toHaveBeenCalledTimes(3)
})

test('composed intent ignores touch hover, cancels dwell and acts on touch immediately', () => {
  vi.useFakeTimers()
  const handlers = new Map<
    TriggerEventName,
    (e: { pointerType?: string }) => void
  >()
  const { element, fire, controller } = bind(intent({ delay: 50 }), {
    on: (name, handler) => handlers.set(name, handler),
  })
  element.dispatchEvent(new Event('focus'))
  handlers.get('onPointerEnter')!({ pointerType: 'touch' })
  vi.advanceTimersByTime(50)
  handlers.get('onPointerEnter')!({ pointerType: 'mouse' })
  handlers.get('onPointerLeave')!({})
  handlers.get('onFocus')!({})
  handlers.get('onBlur')!({})
  vi.advanceTimersByTime(50)
  expect(fire).not.toHaveBeenCalled()
  handlers.get('onTouchStart')!({})
  expect(fire).toHaveBeenCalledTimes(1)
  handlers.get('onFocus')!({})
  controller.abort()
  vi.advanceTimersByTime(50)
  expect(fire).toHaveBeenCalledTimes(1)
})

function mockIdle() {
  const request = vi.fn(
    (_callback: () => void, _options?: IdleRequestOptions): number =>
      request.mock.calls.length,
  )
  const cancel = vi.fn()
  vi.stubGlobal('requestIdleCallback', request)
  vi.stubGlobal('cancelIdleCallback', cancel)
  return { request, cancel }
}

test('idle shares one wakeup and cache per owner and deadline', () => {
  const { request, cancel } = mockIdle()
  const owner = {}
  const stale = bind(idle(), { owner })
  const first = bind(idle(), { owner })
  const second = bind(idle({}), { owner })
  const other = bind(idle(), { owner: {} })
  const later = bind(idle({ timeout: 500 }), { owner })
  expect(request).toHaveBeenCalledTimes(3)
  expect(request.mock.calls[0]![1]).toBeUndefined()
  expect(request.mock.calls[2]![1]).toEqual({ timeout: 500 })
  stale.controller.abort()
  expect(cancel).not.toHaveBeenCalled()
  other.controller.abort()
  expect(cancel).toHaveBeenCalledWith(2)
  for (const [run] of request.mock.calls) {
    run()
  }
  expect(stale.fire).not.toHaveBeenCalled()
  expect(other.fire).not.toHaveBeenCalled()
  expect(first.fire).toHaveBeenCalledExactlyOnceWith(idle, expect.any(Map))
  const cache = first.fire.mock.calls[0]![1]
  expect(second.fire.mock.calls[0]![1]).toBe(cache)
  expect(later.fire.mock.calls[0]![1]).not.toBe(cache)
})

test('a cancelled idle wakeup cannot drain or remove a replacement for the same owner', () => {
  const { request, cancel } = mockIdle()
  const owner = {}
  const first = bind(idle(), { owner })
  first.controller.abort()
  expect(cancel).toHaveBeenCalledWith(1)
  const second = bind(idle(), { owner })
  request.mock.calls[0]![0]()
  const third = bind(idle(), { owner })
  expect(request).toHaveBeenCalledTimes(2)
  expect(second.fire).not.toHaveBeenCalled()
  request.mock.calls[1]![0]()
  expect(first.fire).not.toHaveBeenCalled()
  expect(second.fire).toHaveBeenCalledOnce()
  expect(third.fire).toHaveBeenCalledOnce()
})

function mockVisibility() {
  let notify!: (visible: boolean) => void
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        callback: (entries: Array<{ isIntersecting: boolean }>) => void,
      ) {
        notify = (isIntersecting) => callback([{ isIntersecting }])
      }
      observe() {}
      disconnect = disconnect
    },
  )
  return { notify: (visible: boolean) => notify(visible), disconnect }
}

test('leaving visibility cancels dwell and stale observer notifications are ignored', () => {
  vi.useFakeTimers()
  const { notify, disconnect } = mockVisibility()
  const { fire, controller } = bind(visible({ delay: 80 }))
  notify(true)
  notify(false)
  vi.advanceTimersByTime(80)
  expect(fire).not.toHaveBeenCalled()
  notify(true)
  vi.advanceTimersByTime(80)
  controller.abort()
  notify(true)
  vi.advanceTimersByTime(80)
  expect(disconnect).toHaveBeenCalledOnce()
  expect(fire).toHaveBeenCalledOnce()
})

test('a one-shot host can abort a visible group on its first synchronous emission', () => {
  const { notify, disconnect } = mockVisibility()
  const controller = new AbortController()
  const next = vi.fn()
  const fire = vi.fn(() => controller.abort())
  bind(whileVisible(any(mount(), focus(), createTrigger(next)())), {
    signal: controller.signal,
    fire,
  })
  notify(true)
  expect(fire).toHaveBeenCalledExactlyOnceWith(mount)
  expect(next).not.toHaveBeenCalled()
  expect(disconnect).toHaveBeenCalledOnce()
})

test('whileVisible disposes partial subscriptions when a child fails to bind', () => {
  const { notify } = mockVisibility()
  const dispose = vi.fn()
  let late!: () => void
  const subscribe = createTrigger((context) => {
    late = context.fire
    return dispose
  })
  const fail = createTrigger(() => {
    throw new Error('setup failed')
  })
  const { fire, controller } = bind(whileVisible(any(subscribe(), fail())))
  expect(() => notify(true)).toThrow('setup failed')
  expect(dispose).toHaveBeenCalledOnce()
  late()
  expect(fire).not.toHaveBeenCalled()
  controller.abort()
  expect(dispose).toHaveBeenCalledOnce()
})

test('leaving visibility cancels a nested intent dwell before re-entry', () => {
  vi.useFakeTimers()
  const { notify } = mockVisibility()
  const { element, fire, controller } = bind(
    whileVisible(intent({ delay: 50 })),
  )
  notify(true)
  element.dispatchEvent(new Event('focus'))
  vi.advanceTimersByTime(25)
  notify(false)
  notify(true)
  element.dispatchEvent(new Event('focus'))
  vi.advanceTimersByTime(25)
  expect(fire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(25)
  expect(fire).toHaveBeenCalledExactlyOnceWith(intent)
  controller.abort()
})

test('whileVisible re-arms gated events and idle without retaining old subscriptions', () => {
  const { request, cancel } = mockIdle()
  const { notify } = mockVisibility()
  const on = vi.fn<NonNullable<TriggerContext['on']>>()
  const trigger = whileVisible(any(idle(), focus()))
  expect(trigger.events).toContain('onFocus')
  const { fire, controller } = bind(trigger, { on })
  const enter = on.mock.calls.find(([name]) => name === 'onFocus')![1]
  enter({})
  expect(request).not.toHaveBeenCalled()
  notify(true)
  notify(false)
  enter({})
  expect(fire).not.toHaveBeenCalled()
  expect(cancel).toHaveBeenCalledOnce()
  notify(true)
  enter({})
  request.mock.calls[0]![0]()
  request.mock.calls[1]![0]()
  expect(fire).toHaveBeenNthCalledWith(1, focus)
  expect(fire).toHaveBeenNthCalledWith(2, idle, expect.any(Map))
  controller.abort()
  enter({})
  notify(true)
  expect(request).toHaveBeenCalledTimes(2)
  expect(fire).toHaveBeenCalledTimes(2)
})

test('media responds to initial and subsequent matches until abort', () => {
  const list = Object.assign(new EventTarget(), { matches: true })
  vi.stubGlobal('matchMedia', () => list)
  const { fire, controller } = bind(media('(width > 800px)'))
  expect(fire).toHaveBeenCalledOnce()
  list.matches = false
  list.dispatchEvent(new Event('change'))
  list.matches = true
  list.dispatchEvent(new Event('change'))
  controller.abort()
  list.dispatchEvent(new Event('change'))
  expect(fire).toHaveBeenCalledTimes(2)
})

test('missing browser capabilities do not substitute other triggers', () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestIdleCallback', undefined)
  vi.stubGlobal('IntersectionObserver', undefined)
  vi.stubGlobal('matchMedia', undefined)
  const fire = vi.fn()
  for (const trigger of [
    idle(),
    visible(),
    whileVisible(mount()),
    media('all'),
  ]) {
    bind(trigger, { fire })
  }
  vi.runAllTimers()
  expect(fire).not.toHaveBeenCalled()
})
