import { afterEach, describe, expect, test, vi } from 'vitest'
import { createBrowserHistory } from '../src'
import type { RouterHistory } from '../src'

function createBrowserHistoryHarness(
  createHref?: (path: string) => string,
  index = 0,
) {
  const listeners = new Map<string, (event: any) => any>()
  const location = {
    pathname: '/',
    search: '',
    hash: '',
  }
  const pushState = vi.fn()
  const replaceState = vi.fn()
  const go = vi.fn()
  const nativeHistory = {
    state: { __TSR_index: index, __TSR_key: 'initial' },
    length: 1,
    pushState,
    replaceState,
    back: vi.fn(() => go(-1)),
    forward: vi.fn(() => go(1)),
    go,
  }
  const window = {
    location,
    history: nativeHistory,
    addEventListener: vi.fn((type: string, listener: (event: any) => any) => {
      listeners.set(type, listener)
    }),
    removeEventListener: vi.fn((type: string) => {
      listeners.delete(type)
    }),
    dispatchEvent: (event: { type: string }) =>
      listeners.get(event.type)?.(event),
  }
  const history = createBrowserHistory({ window, createHref })

  return {
    history,
    pushState,
    replaceState,
    window,
  }
}

describe('createBrowserHistory', () => {
  test('passes the original destination to a custom formatter', () => {
    const { history, pushState } = createBrowserHistoryHarness(
      (href) => '/mapped?value=' + encodeURIComponent(href),
    )
    history.push('/a\tb')
    history.flush()
    expect(pushState).toHaveBeenCalledWith(
      expect.anything(),
      '',
      '/mapped?value=%2Fa%09b',
    )
    expect(history.location.href).toBe('/ab')
    history.destroy()
  })

  test.each(['/a\x00b?q=a\x01b#/\\section\x7f', '/a\tb?q=a\nb#/\\section\r'])(
    'preserves the browser interpretation of %j',
    (href) => {
      const originalHref = window.location.href
      const expected = new URL(href, originalHref)
      const history = createBrowserHistory()
      try {
        expect(new URL(history.createHref(href), originalHref).href).toBe(
          expected.href,
        )
        history.push(href)
        history.flush()
        expect(window.location.href).toBe(expected.href)
        expect(new URL(history.location.href, originalHref).href).toBe(
          expected.href,
        )
      } finally {
        history.destroy()
        window.history.replaceState(null, '', originalHref)
      }
    },
  )

  test('coalesces consecutive replaces into the latest replace', async () => {
    const { history, pushState, replaceState } = createBrowserHistoryHarness()

    history.replace('/first', { value: 1 })
    history.replace('/second', { value: 2 })
    await Promise.resolve()

    expect(pushState).not.toHaveBeenCalled()
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(replaceState).toHaveBeenCalledWith(
      expect.objectContaining({ value: 2 }),
      '',
      '/second',
    )
    history.destroy()
  })

  test('promotes a queued replace to a push', async () => {
    const { history, pushState, replaceState } = createBrowserHistoryHarness()

    history.replace('/first', { value: 1 })
    history.push('/second', { value: 2 })
    await Promise.resolve()

    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(pushState).toHaveBeenCalledWith(
      expect.objectContaining({ value: 2, __TSR_index: 1 }),
      '',
      '/second',
    )
    history.destroy()
  })

  test('makes one entry of consecutive pushes', async () => {
    const { history, pushState } = createBrowserHistoryHarness(undefined, 3)

    history.push('/first')
    history.push('/second')
    await Promise.resolve()

    expect(pushState).toHaveBeenCalledOnce()
    expect(pushState).toHaveBeenCalledWith(
      expect.objectContaining({ __TSR_index: 4 }),
      '',
      '/second',
    )
    history.push('/third')
    expect(history.location.state.__TSR_index).toBe(5)
    history.destroy()
  })

  test('keeps a queued push when followed by a replace', async () => {
    const { history, pushState, replaceState } = createBrowserHistoryHarness()

    history.push('/first', { value: 1 })
    history.replace('/second', { value: 2 })
    await Promise.resolve()

    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(pushState).toHaveBeenCalledWith(
      expect.objectContaining({ value: 2 }),
      '',
      '/second',
    )
    history.destroy()
  })

  test('flushes a later action after an explicit flush', async () => {
    const { history, pushState, replaceState } = createBrowserHistoryHarness()

    history.replace('/first', { value: 1 })
    history.flush()
    await Promise.resolve()
    history.replace('/second', { value: 2 })
    await Promise.resolve()

    expect(pushState).not.toHaveBeenCalled()
    expect(replaceState).toHaveBeenCalledTimes(2)
    expect(replaceState).toHaveBeenLastCalledWith(
      expect.objectContaining({ value: 2 }),
      '',
      '/second',
    )
    history.destroy()
  })

  test.each([
    '//evil.com/path',
    '///evil.com/path',
    '/\\evil.com/path',
    '/\\\\evil.com/path',
    '/\\/evil.com/path',
    '\\/evil.com/path',
    '\\\\evil.com/path',
    ' /\\evil.com/path',
    '\x01//evil.com/path',
    '/\t/evil.com/path',
  ])('sanitizes %j before calling the native History API', async (href) => {
    const { history, pushState } = createBrowserHistoryHarness()

    history.push(href)
    await Promise.resolve()

    expect(pushState).toHaveBeenCalledOnce()
    const pushedHref = pushState.mock.calls[0]![2]
    const serializedUrl = new URL(pushedHref, 'https://victim.example')
    expect(serializedUrl.origin).toBe('https://victim.example')
    expect(serializedUrl.pathname).toBe(
      href === '\x01//evil.com/path' ? '/%01//evil.com/path' : '/evil.com/path',
    )
    expect(
      new URL(history.location.href, 'https://victim.example').origin,
    ).toBe('https://victim.example')
    history.destroy()
  })

  test('does not exempt a normal traversal from beforeunload blockers', () => {
    const { history, window } = createBrowserHistoryHarness()
    history.block({ blockerFn: vi.fn(), enableBeforeUnload: true })

    history.back()
    const event = {
      type: 'beforeunload',
      preventDefault: vi.fn(),
      returnValue: undefined,
    }
    window.dispatchEvent(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(event.returnValue).toBe('')
    history.destroy()
  })

  test('exempts an ignored document traversal from beforeunload blockers', () => {
    const { history, window } = createBrowserHistoryHarness()
    history.block({ blockerFn: vi.fn(), enableBeforeUnload: true })

    history.back({ ignoreBlocker: true })
    const event = {
      type: 'beforeunload',
      preventDefault: vi.fn(),
      returnValue: undefined,
    }
    window.dispatchEvent(event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(event.returnValue).toBeUndefined()
    history.destroy()
  })

  test('passes the logical requested destination to blockers', async () => {
    const { history } = createBrowserHistoryHarness(
      () => '/mapped/../browser-destination',
    )
    const blockerFn = vi.fn(() => true)
    history.block({ blockerFn, enableBeforeUnload: false })

    history.push('/logical/../destination?query=value#hash')
    await Promise.resolve()

    expect(blockerFn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PUSH',
        nextLocation: expect.objectContaining({
          href: '/logical/../destination?query=value#hash',
          pathname: '/logical/../destination',
          search: '?query=value',
          hash: '#hash',
        }),
      }),
    )
    history.destroy()
  })

  test('normalizes the final result of a custom createHref', async () => {
    const { history, pushState, replaceState } = createBrowserHistoryHarness(
      () => ' \t/\\evil.example/path',
    )

    expect(history.createHref('/safe')).toBe('/evil.example/path')

    history.push('/safe')
    await Promise.resolve()
    history.replace('/safe')
    await Promise.resolve()

    expect(pushState).toHaveBeenCalledWith(
      expect.anything(),
      '',
      '/evil.example/path',
    )
    expect(replaceState).toHaveBeenCalledWith(
      expect.anything(),
      '',
      '/evil.example/path',
    )
    expect(history.location.href).toBe('/safe')
    history.destroy()
  })

  test('keeps the optimistic location in the logical URL space', async () => {
    const { history, pushState } = createBrowserHistoryHarness(
      () => '/mapped/../browser-destination',
    )

    history.push('/logical/../destination?query=value#hash')
    await Promise.resolve()

    expect(history.location).toMatchObject({
      href: '/logical/../destination?query=value#hash',
      pathname: '/logical/../destination',
      search: '?query=value',
      hash: '#hash',
    })
    expect(pushState).toHaveBeenCalledWith(
      expect.anything(),
      '',
      '/mapped/../browser-destination',
    )
    history.destroy()
  })

  test('does not retain a beforeunload exemption after a same-document traversal', async () => {
    const { history, window } = createBrowserHistoryHarness()
    history.block({ blockerFn: vi.fn(), enableBeforeUnload: true })

    history.back({ ignoreBlocker: true })
    await window.dispatchEvent({ type: 'popstate' })

    const event = {
      type: 'beforeunload',
      preventDefault: vi.fn(),
      returnValue: undefined,
    }
    window.dispatchEvent(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(event.returnValue).toBe('')
    history.destroy()
  })

  test('keeps updating the browser after a state that it cannot store', async () => {
    const reported = vi.fn()
    vi.stubGlobal('queueMicrotask', (callback: () => void) => {
      Promise.resolve().then(callback).catch(reported)
    })
    const { history, pushState, window } = createBrowserHistoryHarness()
    pushState.mockImplementationOnce(() => {
      throw new Error('could not be cloned')
    })

    history.push('/a', { onClose: () => {} })
    await new Promise((resolve) => setTimeout(resolve))
    expect(reported).toHaveBeenCalledOnce()

    // Changes that other code makes still count.
    const subscriber = vi.fn()
    history.subscribe(subscriber)
    window.history.pushState({}, '', '/other')
    expect(subscriber).toHaveBeenCalledOnce()

    history.push('/b')
    await new Promise((resolve) => setTimeout(resolve))
    vi.unstubAllGlobals()

    expect(pushState.mock.calls.map((call) => call[2])).toEqual([
      '/a',
      '/other',
      '/b',
    ])
    history.destroy()
  })

  test('keeps a navigation that starts while the browser history changes', async () => {
    const { history, pushState } = createBrowserHistoryHarness()
    // For example a page view tracker that patches `history.pushState`.
    pushState.mockImplementationOnce(() => {
      history.push('/b')
    })

    history.push('/a')
    await Promise.resolve()
    await Promise.resolve()

    expect(history.location.pathname).toBe('/b')
    expect(pushState.mock.calls.map((call) => call[2])).toEqual(['/a', '/b'])
    history.destroy()
  })

  test('a blocked navigation does not undo one that ignores the blocker', async () => {
    const { history, window } = createBrowserHistoryHarness()
    const blockerFn = vi.fn(({ action }) => action === 'PUSH')
    history.block({ blockerFn, enableBeforeUnload: false })

    history.push('/blocked')
    history.push('/accepted', {}, { ignoreBlocker: true })
    await Promise.resolve()
    await Promise.resolve()
    expect(history.location.pathname).toBe('/accepted')

    window.location.pathname = '/'
    await window.dispatchEvent({ type: 'popstate' })
    expect(blockerFn).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'BACK',
        currentLocation: expect.objectContaining({ pathname: '/accepted' }),
        nextLocation: expect.objectContaining({ pathname: '/' }),
      }),
    )
    expect(history.location.pathname).toBe('/')
    history.destroy()
  })

  test.each<
    [string, number, Record<string, unknown>, (history: RouterHistory) => void]
  >([
    ['back()', -1, { type: 'BACK' }, (history) => history.back()],
    ['forward()', 1, { type: 'FORWARD' }, (history) => history.forward()],
    ['go(1)', 1, { type: 'GO', index: 1 }, (history) => history.go(1)],
    ['go(-2)', -2, { type: 'GO', index: -2 }, (history) => history.go(-2)],
  ])(
    '%s moves the browser and reports it afterwards',
    async (_name, distance, action, traverse) => {
      const { history, window } = createBrowserHistoryHarness(undefined, 5)
      const subscriber = vi.fn()
      history.subscribe(subscriber)

      traverse(history)
      expect(window.history.go.mock.calls).toEqual([[distance]])
      expect(subscriber).not.toHaveBeenCalled()

      window.location.pathname = '/target'
      window.history.state = { __TSR_index: 5 + distance, __TSR_key: 'target' }
      await window.dispatchEvent({ type: 'popstate' })
      expect(subscriber.mock.calls).toEqual([
        [
          {
            action,
            location: expect.objectContaining({ pathname: '/target' }),
          },
        ],
      ])
      history.destroy()
    },
  )

  test('reports the buttons of the browser by their distance', async () => {
    const { history, window } = createBrowserHistoryHarness(undefined, 5)
    const actions: Array<unknown> = []
    history.subscribe(({ action }) => actions.push(action))

    // `go(1)` does not change how later traversals are reported.
    history.go(1)
    for (const index of [6, 7, 6, 3]) {
      window.history.state = { __TSR_index: index, __TSR_key: `${index}` }
      await window.dispatchEvent({ type: 'popstate' })
    }

    expect(actions).toEqual([
      { type: 'GO', index: 1 },
      { type: 'FORWARD' },
      { type: 'BACK' },
      { type: 'GO', index: -3 },
    ])
    history.destroy()
  })

  test('undoes a blocked traversal without asking again', async () => {
    const { history, window } = createBrowserHistoryHarness()
    const blockerFn = vi.fn(() => true)
    history.block({ blockerFn })
    const subscriber = vi.fn()
    history.subscribe(subscriber)

    window.location.pathname = '/two-ahead'
    window.history.state = { __TSR_index: 2, __TSR_key: 'two-ahead' }
    await window.dispatchEvent({ type: 'popstate' })

    expect(blockerFn).toHaveBeenCalledOnce()
    expect(window.history.go.mock.calls).toEqual([[-2]])

    // The browser returns to the page that has not been left.
    window.location.pathname = '/'
    window.history.state = { __TSR_index: 0, __TSR_key: 'initial' }
    await window.dispatchEvent({ type: 'popstate' })
    expect(blockerFn).toHaveBeenCalledOnce()
    expect(subscriber).not.toHaveBeenCalled()

    window.location.pathname = '/ahead'
    window.history.state = { __TSR_index: 1, __TSR_key: 'ahead' }
    await window.dispatchEvent({ type: 'popstate' })
    expect(blockerFn).toHaveBeenCalledTimes(2)
    history.destroy()
  })

  test('ignoreBlocker exempts a single traversal', async () => {
    const { history, window } = createBrowserHistoryHarness()
    const blockerFn = vi.fn(() => false)
    history.block({ blockerFn })

    history.forward({ ignoreBlocker: true })
    window.history.state = { __TSR_index: 1, __TSR_key: 'first' }
    await window.dispatchEvent({ type: 'popstate' })
    expect(blockerFn).not.toHaveBeenCalled()

    window.history.state = { __TSR_index: 2, __TSR_key: 'second' }
    await window.dispatchEvent({ type: 'popstate' })
    expect(blockerFn).toHaveBeenCalledOnce()
    history.destroy()
  })

  test('ends at the URL of the browser when it moves on while a blocker is asked', async () => {
    const { history, window } = createBrowserHistoryHarness()
    const answers: Array<(isBlocked: boolean) => void> = []
    history.block({
      blockerFn: () =>
        new Promise((resolve) => {
          answers.push(resolve)
        }),
    })

    window.location.pathname = '/b'
    window.history.state = { __TSR_index: 1, __TSR_key: 'b' }
    const first = window.dispatchEvent({ type: 'popstate' })
    window.location.pathname = '/c'
    window.history.state = { __TSR_index: 2, __TSR_key: 'c' }
    const second = window.dispatchEvent({ type: 'popstate' })

    answers[0]!(false)
    await first
    expect(history.location.pathname).toBe('/')
    answers[1]!(false)
    await second
    expect(history.location.pathname).toBe('/c')
    history.destroy()
  })

  test.each<[string, Array<(() => boolean) | boolean | undefined>, boolean]>([
    ['no blocker', [], false],
    ['a blocker without the option', [undefined], true],
    ['true', [true], true],
    ['false', [false], false],
    ['a function that returns true', [() => true], true],
    ['a function that returns false', [() => false], false],
    ['one blocker of two', [false, () => true], true],
  ])('asks before the document unloads: %s', (_name, options, asks) => {
    const { history, window } = createBrowserHistoryHarness()
    for (const enableBeforeUnload of options) {
      history.block({ blockerFn: vi.fn(), enableBeforeUnload })
    }
    const event = {
      type: 'beforeunload',
      preventDefault: vi.fn(),
      returnValue: undefined,
    }
    window.dispatchEvent(event)

    expect(event.preventDefault).toHaveBeenCalledTimes(asks ? 1 : 0)
    expect(event.returnValue).toBe(asks ? '' : undefined)
    history.destroy()
  })

  test.each([
    ['without a key', {}, 1],
    ['with a key', { __TSR_index: 3, __TSR_key: 'known' }, 0],
    ['with the key of an older version', { __TSR_index: 3, key: 'known' }, 0],
  ])('starts on an entry %s', (_name, state, writes) => {
    const replaceState = vi.fn()
    const history = createBrowserHistory({
      window: {
        location: { pathname: '/', search: '', hash: '' },
        history: { state, replaceState, pushState: vi.fn() },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    })

    expect(replaceState.mock.calls).toEqual(
      Array.from({ length: writes }, () => [
        {
          __TSR_index: 0,
          __TSR_key: expect.any(String),
          key: expect.any(String),
        },
        '',
      ]),
    )
    history.destroy()
  })

  describe('with other code that uses the browser history', () => {
    const { pushState, replaceState } = window.history

    afterEach(() => {
      window.history.replaceState(null, '', '/')
    })

    test('follows it', () => {
      const history = createBrowserHistory()
      const subscriber = vi.fn()
      history.subscribe(subscriber)

      window.history.pushState({ __TSR_index: 1 }, '', '/pushed')
      window.history.replaceState({ __TSR_index: 1 }, '', '/replaced')
      expect(
        subscriber.mock.calls.map(([{ action, location }]) => [
          action,
          location.pathname,
        ]),
      ).toEqual([
        [{ type: 'PUSH' }, '/pushed'],
        [{ type: 'REPLACE' }, '/replaced'],
      ])

      // How other projects write to the URL without a new load.
      history._ignoreSubscribers = true
      window.history.replaceState({ __TSR_index: 1 }, '', '/silent')
      history._ignoreSubscribers = false
      expect(subscriber).toHaveBeenCalledTimes(2)
      history.destroy()
    })

    test('ends at the URL that other code sets right after a navigation', async () => {
      const history = createBrowserHistory()
      history.push('/home')
      window.history.replaceState({}, '', '/welcome')
      await Promise.resolve()

      expect(window.location.pathname).toBe('/welcome')
      expect(history.location.pathname).toBe('/welcome')
      expect(history.canGoBack()).toBe(true)
      history.destroy()
    })

    test('puts an entry of other code on top of a navigation right before it', async () => {
      const history = createBrowserHistory()
      history.push('/home')
      window.history.pushState({}, '', '/home#dialog')
      await Promise.resolve()
      expect(window.location.hash).toBe('#dialog')
      expect(history.location.hash).toBe('#dialog')

      const popped = new Promise((resolve) => {
        window.addEventListener('popstate', resolve, { once: true })
      })
      window.history.back()
      await popped
      expect(window.location.href).toMatch(/\/home$/)
      expect(history.location.href).toBe('/home')
      history.destroy()
    })

    test('shows its own changes to code that patches the browser history later', () => {
      const history = createBrowserHistory()
      const subscriber = vi.fn()
      history.subscribe(subscriber)
      const patched = window.history.pushState
      const tracker = vi.fn()
      window.history.pushState = function (...args) {
        tracker(args[2])
        return patched.apply(this, args)
      }

      history.push('/tracked')
      history.flush()

      expect(tracker.mock.calls).toEqual([['/tracked']])
      expect(subscriber).toHaveBeenCalledOnce()
      expect(window.location.pathname).toBe('/tracked')
      history.destroy()
    })

    test('leaves the browser history alone once it is destroyed', async () => {
      const history = createBrowserHistory()
      history.push('/late')
      history.destroy()
      expect(window.history.pushState).toBe(pushState)
      expect(window.history.replaceState).toBe(replaceState)

      history.replace('/later')
      await Promise.resolve()
      history.flush()
      expect(window.location.pathname).toBe('/')
    })

    test('keeps working when another history of the page is destroyed', () => {
      const other = createBrowserHistory()
      const history = createBrowserHistory()
      other.destroy()

      history.push('/still-here')
      history.flush()
      expect(window.location.pathname).toBe('/still-here')
      history.destroy()
    })
  })
})
