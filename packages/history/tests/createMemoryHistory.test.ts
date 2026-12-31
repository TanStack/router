import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '../src'

describe('createMemoryHistory', () => {
  test.each([
    ['//example.com/path', '/example.com/path'],
    ['/\\example.com/path', '/example.com/path'],
    ['\\/example.com/path', '/example.com/path'],
    ['\\\\example.com/path', '/example.com/path'],
    [' \t/\r\\example.com/path', '/example.com/path'],
    ['/\t/example.com/path', '/example.com/path'],
    ['/a\tb?q=a\nb#section\r', '/ab?q=ab#section'],
    ['/a\u0000b?q=a\u0001b#section\u007f', '/a%00b?q=a%01b#section%7F'],
    ['/', '/'],
    ['/posts/123?sort=new#comments', '/posts/123?sort=new#comments'],
    ['/caf%C3%A9?q=%2F#//section', '/caf%C3%A9?q=%2F#//section'],
    ['/a//b?q=//value#\\/section', '/a//b?q=//value#\\/section'],
    ['/%2Fexample.com/path', '/%2Fexample.com/path'],
  ])('creates href %j consistent with navigation', (href, expected) => {
    const history = createMemoryHistory()
    const location = history.location
    const createdHref = history.createHref(href)

    expect(createdHref).toBe(expected)
    expect(history.location).toBe(location)
    expect(new URL(createdHref, 'https://app.example').origin).toBe(
      'https://app.example',
    )

    history.push(href)
    expect(history.location.href).toBe(createdHref)
  })

  test('exposes the current blocker registry after registration and removal', () => {
    const history = createMemoryHistory()
    const first = { blockerFn: vi.fn(() => true) }
    const second = { blockerFn: vi.fn(() => false) }

    expect(history._getBlockers()).toEqual([])

    const removeFirst = history.block(first)
    const removeSecond = history.block(second)
    expect(history._getBlockers()).toEqual([first, second])

    removeFirst()
    expect(history._getBlockers()).toEqual([second])

    removeSecond()
    expect(history._getBlockers()).toEqual([])
  })

  test('back', () => {
    const initialEntry = '/initial'
    const history = createMemoryHistory({ initialEntries: [initialEntry] })
    history.push('/a')
    history.push('/b')
    history.push('/c')
    history.back()
    expect(history.location.pathname).toBe('/b')
    history.back()
    expect(history.location.pathname).toBe('/a')
    history.back()
    expect(history.location.pathname).toBe(initialEntry)
    // check that back does nothing when there is no back history
    history.back()
    expect(history.location.pathname).toBe(initialEntry)
  })

  test('forward', () => {
    const history = createMemoryHistory()
    history.push('/a')
    history.push('/b')
    history.push('/c')
    history.back()
    history.back()
    expect(history.location.pathname).toBe('/a')
    history.forward()
    expect(history.location.pathname).toBe('/b')
    history.forward()
    expect(history.location.pathname).toBe('/c')
    // check that forward does nothing when there is no forward history
    history.forward()
    expect(history.location.pathname).toBe('/c')
  })

  test('push and back #1916', () => {
    const history = createMemoryHistory()
    history.push('/a')
    expect(history.location.pathname).toBe('/a')
    history.push('/b')
    expect(history.location.pathname).toBe('/b')
    history.push('/c')
    expect(history.location.pathname).toBe('/c')
    history.back()
    expect(history.location.pathname).toBe('/b')
    history.push('/d')
    expect(history.location.pathname).toBe('/d')
    history.back()
    expect(history.location.pathname).toBe('/b')
  })

  test('discards forward entries and their state when pushing a new branch', () => {
    const initialEntries = ['/']
    const history = createMemoryHistory({ initialEntries })
    history.push('/kept', { marker: 'kept' })
    const keptState = history.location.state
    history.push('/discarded-first', { marker: 'discarded-first' })
    history.push('/discarded-last', { marker: 'discarded-last' })
    history.go(-2)
    history.push('/new', { marker: 'new' })

    expect(initialEntries).toEqual(['/', '/kept', '/new'])
    expect(history.length).toBe(3)
    expect(history.location.pathname).toBe('/new')
    expect(history.location.state).toMatchObject({
      __TSR_index: 2,
      marker: 'new',
    })
    const newState = history.location.state

    history.forward()
    expect(history.location.pathname).toBe('/new')
    expect(history.location.state).toBe(newState)

    history.back()
    expect(history.location.pathname).toBe('/kept')
    expect(history.location.state).toBe(keptState)

    history.forward()
    expect(history.location.pathname).toBe('/new')
    expect(history.location.state).toBe(newState)
  })

  test('reports each traversal and stays inside of its entries', () => {
    const history = createMemoryHistory({ initialEntries: ['/a', '/b', '/c'] })
    const visits: Array<unknown> = []
    history.subscribe(({ action, location }) => {
      visits.push([action, location.pathname])
    })

    history.back()
    history.forward()
    history.go(-9)
    history.go(9)
    history.go(0)

    expect(visits).toEqual([
      [{ type: 'BACK' }, '/b'],
      [{ type: 'FORWARD' }, '/c'],
      [{ type: 'GO', index: -9 }, '/a'],
      [{ type: 'GO', index: 9 }, '/c'],
      [{ type: 'GO', index: 0 }, '/c'],
    ])
  })

  test.each([
    [undefined, '/c'],
    [0, '/a'],
    [1, '/b'],
    [9, '/c'],
    [-1, '/a'],
  ])('starts at initialIndex %s', (initialIndex, pathname) => {
    const history = createMemoryHistory({
      initialEntries: ['/a', '/b', '/c'],
      initialIndex,
    })
    expect(history.location.pathname).toBe(pathname)
  })

  test('counts its entries itself', () => {
    const history = createMemoryHistory()
    const stale = { key: 'stale', __TSR_key: 'stale', __TSR_index: 99 }

    history.push('/a', stale)
    expect(history.location.state.__TSR_index).toBe(1)
    expect(history.location.state.__TSR_key).not.toBe('stale')

    history.replace('/b', stale)
    expect(history.location.state.__TSR_index).toBe(1)
    expect(history.location.state.__TSR_key).not.toBe('stale')
  })

  test('length', () => {
    const history = createMemoryHistory()
    expect(history.length).toBe(1)
    history.push('/a')
    expect(history.length).toBe(2)
    history.replace('/b')
    expect(history.length).toBe(2)
    history.back()
    expect(history.length).toBe(2)
    history.push('/c')
    expect(history.length).toBe(2)
  })

  test('state', () => {
    const history = createMemoryHistory()
    history.push('/a', { i: 1 })
    expect((history.location.state as any).i).toBe(1)
    history.replace('/b', { i: 2 })
    expect((history.location.state as any).i).toBe(2)
    history.back()
    expect((history.location.state as any).i).toBeUndefined()
    history.push('/c', { i: 3 })
    expect((history.location.state as any).i).toBe(3)
  })

  test('block prevents navigation', async () => {
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const blockerFn = vi.fn(() => true) // Always block

    const unblock = history.block({
      blockerFn,
      enableBeforeUnload: false,
    })

    await history.push('/a')

    // Navigation should be blocked
    expect(history.location.pathname).toBe('/')
    expect(blockerFn).toHaveBeenCalled()

    unblock()
  })

  test('block allows navigation when blockerFn returns false', async () => {
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const blockerFn = vi.fn(() => false) // Never block

    const unblock = history.block({
      blockerFn,
      enableBeforeUnload: false,
    })

    await history.push('/a')

    // Navigation should proceed
    expect(history.location.pathname).toBe('/a')
    expect(blockerFn).toHaveBeenCalled()

    unblock()
  })

  test('asks its blockers one after the other until one blocks', async () => {
    const history = createMemoryHistory()
    const first = vi.fn(() => false)
    const second = vi.fn(() => true)
    const third = vi.fn(() => false)
    for (const blockerFn of [first, second, third]) {
      history.block({ blockerFn })
    }

    history.push('/a')
    await new Promise((resolve) => setTimeout(resolve))

    expect(history.location.pathname).toBe('/')
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
    expect(third).not.toHaveBeenCalled()
  })

  test('a navigation that waits for a blocker gets the place at which it is made', async () => {
    const history = createMemoryHistory({ initialEntries: ['/list'] })
    history.block({ blockerFn: async () => false })
    // The page of a record goes to its first tab.
    history.push('/record')
    history.replace('/record/letters')
    await vi.waitUntil(() => history.location.pathname === '/record/letters')
    expect(history.canGoBack()).toBe(true)
    history.back()
    expect(history.location.pathname).toBe('/list')
    expect(history.canGoBack()).toBe(false)
  })

  test('a blocker sees the entry that the navigation creates', () => {
    const history = createMemoryHistory({ initialEntries: ['/form'] })
    const blockerFn = vi.fn(() => true)
    history.block({ blockerFn })

    history.push('/next', { from: 'menu' })
    history.replace('/other')
    expect(blockerFn.mock.calls).toEqual([
      [
        expect.objectContaining({
          action: 'PUSH',
          nextLocation: expect.objectContaining({
            pathname: '/next',
            state: expect.objectContaining({ from: 'menu', __TSR_index: 1 }),
          }),
        }),
      ],
      [
        expect.objectContaining({
          action: 'REPLACE',
          nextLocation: expect.objectContaining({
            pathname: '/other',
            state: expect.objectContaining({ __TSR_index: 0 }),
          }),
        }),
      ],
    ])
  })

  test('unblock removes blocker', async () => {
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const blockerFn = vi.fn(() => true) // Always block

    const unblock = history.block({
      blockerFn,
      enableBeforeUnload: false,
    })

    // Unblock immediately
    unblock()

    await history.push('/a')

    // Navigation should proceed since blocker was removed
    expect(history.location.pathname).toBe('/a')
    expect(blockerFn).not.toHaveBeenCalled()
  })
})
