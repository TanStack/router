import { expect, test, vi } from 'vitest'
import { createHistory, parseHref } from '../src'
import type { NavigationBlocker } from '../src'

// Other projects connect the router to a history of their own like this.
function createHostedHistory() {
  const entries = ['/']
  let index = 0
  let blockers: Array<NavigationBlocker> = []
  const go = (n: number) => {
    index += n
  }
  const history = createHistory({
    getLocation: () =>
      parseHref(entries[index]!, { __TSR_index: index, key: `${index}` }),
    getLength: () => entries.length,
    pushState: (path) => {
      entries.splice(++index, Infinity, path)
    },
    replaceState: (path) => {
      entries[index] = path
    },
    go,
    back: () => go(-1),
    forward: () => go(1),
    createHref: (path) => '/host' + path,
    getBlockers: () => blockers,
    setBlockers: (next) => {
      blockers = next
    },
    notifyOnIndexChange: false,
  })
  return { history, getBlockers: () => blockers }
}

test('a custom history that reports traversals itself has the new location at once', () => {
  const { history } = createHostedHistory()
  const subscriber = vi.fn()
  history.subscribe(subscriber)

  history.push('/a')
  history.push('/b')
  expect(subscriber).toHaveBeenCalledTimes(2)
  expect(history.createHref('/b')).toBe('/host/b')

  history.back()
  expect(history.location.pathname).toBe('/a')
  history.forward()
  expect(history.location.pathname).toBe('/b')
  history.go(-2)
  expect(history.location.pathname).toBe('/')
  expect(subscriber).toHaveBeenCalledTimes(2)
})

test('a custom history gets every change of the blockers', () => {
  const { history, getBlockers } = createHostedHistory()
  const blocker = { blockerFn: vi.fn() }

  const unblock = history.block(blocker)
  expect(getBlockers()).toEqual([blocker])
  expect(history._getBlockers()).toEqual([blocker])

  unblock()
  expect(getBlockers()).toEqual([])
  expect(history._getBlockers()).toEqual([])
})
