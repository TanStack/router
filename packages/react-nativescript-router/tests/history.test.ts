import { describe, expect, test, vi } from 'vitest'
import { createNativeScriptHistory } from '../src/history'
import type { BlockerFnArgs } from '@tanstack/history'

describe('createNativeScriptHistory', () => {
  test('preserves URL state and branches after back navigation', () => {
    const history = createNativeScriptHistory({ initialPath: '/?tab=home' })

    history.push('/posts?sort=new#top', { source: 'test' })
    history.push('/settings')
    history.back()
    history.push('/profile')

    expect(history.location).toMatchObject({
      href: '/profile',
      pathname: '/profile',
      search: '',
      hash: '',
      state: { __TSR_index: 2 },
    })
    expect(history.getStackSnapshot().map((entry) => entry.href)).toEqual([
      '/?tab=home',
      '/posts?sort=new#top',
      '/profile',
    ])
  })

  test('honors an initial index of zero', () => {
    const history = createNativeScriptHistory({
      initialEntries: ['/', '/one', '/two'],
      initialIndex: 0,
    })

    expect(history.location.pathname).toBe('/')
    expect(history.canGoBack()).toBe(false)
  })

  test('assigns a new location key on replace without changing depth', () => {
    const history = createNativeScriptHistory()
    const previousKey = history.location.state.__TSR_key

    history.replace('/replacement')

    expect(history.length).toBe(1)
    expect(history.location.state.__TSR_index).toBe(0)
    expect(history.location.state.__TSR_key).not.toBe(previousKey)
  })

  test('blocks push and pop navigation before mutating history', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    const blocker = vi.fn((_args: BlockerFnArgs) => true)
    history.block({ blockerFn: blocker })

    await history.push('/two')
    expect(history.location.pathname).toBe('/one')

    await history.back()
    expect(history.location.pathname).toBe('/one')
    expect(blocker).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ action: 'PUSH' }),
    )
    expect(blocker).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        action: 'BACK',
        nextLocation: expect.objectContaining({ pathname: '/' }),
      }),
    )
  })

  test('continues an asynchronous blocker and supports ignoreBlocker', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    history.block({ blockerFn: () => Promise.resolve(false) })

    await history.back()
    expect(history.location.pathname).toBe('/')

    history.push('/two', undefined, { ignoreBlocker: true })
    expect(history.location.pathname).toBe('/two')
  })

  test('settles only after an asynchronous blocker decides', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    let allowNavigation!: (blocked: boolean) => void
    history.block({
      blockerFn: () =>
        new Promise<boolean>((resolve) => {
          allowNavigation = resolve
        }),
    })

    const navigation = history.back()
    expect(navigation).toBeInstanceOf(Promise)
    let settled = false
    void navigation!.then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    expect(history.location.pathname).toBe('/one')

    allowNavigation(false)
    await navigation

    expect(settled).toBe(true)
    expect(history.location.pathname).toBe('/')
  })

  test('settles repeated Back requests with a single blocker decision', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    history.push('/two')
    const resolvers: Array<(blocked: boolean) => void> = []
    const blockerFn = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolvers.push(resolve)
        }),
    )
    history.block({ blockerFn })

    const first = history.back()
    const second = history.back()
    expect(blockerFn).toHaveBeenCalledOnce()

    resolvers.at(-1)!(true)
    await Promise.all([first, second])
    expect(history.location.pathname).toBe('/two')

    const third = history.back()
    expect(blockerFn).toHaveBeenCalledTimes(2)
    resolvers.at(-1)!(false)
    await third
    expect(history.location.pathname).toBe('/one')
  })

  test('lets a Back that ignores blockers bypass a pending blocked Back', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    const blockerFn = vi.fn(() => new Promise<boolean>(() => {}))
    history.block({ blockerFn })

    void history.back()
    await history.back({ ignoreBlocker: true })

    expect(blockerFn).toHaveBeenCalledOnce()
    expect(history.location.pathname).toBe('/')
  })

  test('runs a new blocker check for a Back requested from a newer location', async () => {
    const history = createNativeScriptHistory()
    history.push('/one')
    history.push('/two')
    const resolvers: Array<(blocked: boolean) => void> = []
    const blockerFn = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolvers.push(resolve)
        }),
    )
    history.block({ blockerFn })

    const stale = history.back()
    history.replace('/three', undefined, { ignoreBlocker: true })
    const current = history.back()
    expect(blockerFn).toHaveBeenCalledTimes(2)

    resolvers[1]!(false)
    await current
    expect(history.location.pathname).toBe('/one')

    resolvers[0]!(false)
    await stale
    expect(history.location.pathname).toBe('/one')
  })

  test('does not deliver a notification superseded by a nested commit', () => {
    const history = createNativeScriptHistory()
    const received: Array<{ type: string; pathname: string }> = []
    history.subscribe(({ action, location }) => {
      if (action.type === 'PUSH' && location.pathname === '/b') {
        history.replace('/c')
      }
    })
    history.subscribe(({ action, location }) => {
      received.push({ type: action.type, pathname: location.pathname })
    })

    history.push('/b')

    expect(received).toEqual([{ type: 'REPLACE', pathname: '/c' }])
    expect(history.location.pathname).toBe('/c')
  })

  test('notifies when blocker availability changes', () => {
    const history = createNativeScriptHistory()
    const listener = vi.fn()
    const unsubscribe = history.subscribeBlockers(listener)
    const unblock = history.block({ blockerFn: () => false })

    expect(history.hasBlockers()).toBe(true)
    unblock()
    expect(history.hasBlockers()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
  })

  test('exposes a defensive blocker snapshot to host navigation', () => {
    const history = createNativeScriptHistory()
    const blocker = { blockerFn: vi.fn(() => false) }
    const unblock = history.block(blocker)
    const blockers = history.getBlockers()

    expect(blockers).toEqual([blocker])
    expect(blockers).not.toBe(history.getBlockers())

    unblock()
    expect(history.getBlockers()).toEqual([])
  })
})
