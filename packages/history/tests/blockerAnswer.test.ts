import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createBrowserHistory } from '../src'
import type { RouterHistory } from '../src'

let history: RouterHistory

afterEach(() => {
  history.destroy()
})

/** Goes back or forward like the buttons of the browser. */
const go = (distance: -1 | 1) =>
  new Promise((resolve) => {
    window.addEventListener('popstate', resolve, { once: true })
    window.history.go(distance)
  })
const goBack = () => go(-1)

/** Gives a wrong answer the time to have an effect. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('the answer of a blocker about the back button', () => {
  test.each([true, false])(
    'does not count once another navigation has taken place (blocked: %s)',
    async (isBlocked) => {
      history = createBrowserHistory()
      history.push('/list')
      history.flush()
      history.push('/form')
      history.flush()
      const unblock = history.block({
        enableBeforeUnload: false,
        blockerFn: async () => {
          await Promise.resolve()
          // For example because the session of the visitor has ended.
          history.push('/login', {}, { ignoreBlocker: true })
          return isBlocked
        },
      })
      const paths: Array<string> = []
      history.subscribe(({ location }) => paths.push(location.pathname))

      await goBack()
      await vi.waitUntil(() => window.location.pathname === '/login')
      await settle()
      expect(window.location.pathname).toBe('/login')
      expect(history.location.pathname).toBe('/login')
      expect(paths).toEqual(['/login'])

      unblock()
      await goBack()
      expect(window.location.pathname).toBe('/list')
      expect(history.location.pathname).toBe('/list')
      expect(paths).toEqual(['/login', '/list'])
    },
  )

  test('returns to the page that it keeps', async () => {
    history = createBrowserHistory()
    history.push('/list')
    history.flush()
    history.push('/form')
    history.flush()
    const blockerFn = vi.fn(async () => true)
    history.block({ enableBeforeUnload: false, blockerFn })

    await goBack()
    await vi.waitUntil(() => window.location.pathname === '/form')
    expect(history.location.pathname).toBe('/form')
    expect(blockerFn).toHaveBeenCalledTimes(1)

    await goBack()
    await vi.waitUntil(() => window.location.pathname === '/form')
    expect(blockerFn).toHaveBeenCalledTimes(2)
  })

  test('returns to the page that it keeps after a failed update', async () => {
    const pushState = vi.spyOn(window.history, 'pushState')
    history = createBrowserHistory()
    // Browsers limit how often the URL can change.
    pushState.mockImplementationOnce(() => {
      throw new Error('too many calls')
    })
    history.push('/a')
    expect(() => history.flush()).toThrow('too many calls')
    history.push('/draft')
    history.flush()
    history.block({ enableBeforeUnload: false, blockerFn: () => true })

    await goBack()
    await vi.waitUntil(() => window.location.pathname === '/draft')
    expect(history.location.pathname).toBe('/draft')
    history.destroy()
    pushState.mockRestore()
  })

  test.each([true, false])(
    'does not count once the history is destroyed (blocked: %s)',
    async (isBlocked) => {
      history = createBrowserHistory()
      history.push('/closing')
      history.flush()
      let answer!: (isBlocked: boolean) => void
      history.block({
        enableBeforeUnload: false,
        blockerFn: () =>
          new Promise((resolve) => {
            answer = resolve
          }),
      })
      const subscriber = vi.fn()
      history.subscribe(subscriber)

      await goBack()
      const { href } = window.location
      history.destroy()
      answer(isBlocked)
      await settle()
      expect(window.location.href).toBe(href)
      expect(subscriber).not.toHaveBeenCalled()
    },
  )

  describe('while the visitor or the app goes on', () => {
    let answers: Array<(isBlocked: boolean) => void>
    let unblock: () => void
    const actions: Array<unknown> = []

    beforeEach(() => {
      history = createBrowserHistory()
      for (const path of ['/home', '/list', '/form']) {
        history.push(path)
        history.flush()
      }
      answers = []
      unblock = history.block({
        enableBeforeUnload: false,
        blockerFn: () =>
          new Promise((resolve) => {
            answers.push(resolve)
          }),
      })
      actions.length = 0
      history.subscribe(({ action }) => actions.push(action))
    })

    test('returns over two steps', async () => {
      await goBack()
      await goBack()
      expect(window.location.pathname).toBe('/home')
      answers[0]!(true)
      await settle()
      expect(window.location.pathname).toBe('/home')
      answers[1]!(true)
      await vi.waitUntil(() => window.location.pathname === '/form')
      expect(history.location.pathname).toBe('/form')
      expect(actions).toEqual([])

      // The next press counts again.
      unblock()
      await goBack()
      expect(history.location.pathname).toBe('/list')
    })

    test('leaves only when the last step is allowed', async () => {
      await goBack()
      await goBack()
      answers[0]!(false)
      await settle()
      expect(history.location.pathname).toBe('/form')
      answers[1]!(false)
      await vi.waitUntil(() => history.location.pathname === '/home')
      expect(window.location.pathname).toBe('/home')
      expect(actions).toEqual([{ type: 'GO', index: -2 }])
    })

    test('does not reload the page that the visitor has returned to', async () => {
      await goBack()
      await go(1)
      const nativeGo = vi.spyOn(window.history, 'go')
      for (const answer of answers) {
        answer(true)
        await settle()
      }
      // `go(0)` reloads.
      expect(nativeGo).not.toHaveBeenCalled()
      nativeGo.mockRestore()
      expect(window.location.pathname).toBe('/form')
      expect(history.location.pathname).toBe('/form')

      unblock()
      await goBack()
      expect(history.location.pathname).toBe('/list')
    })

    test.each([
      ['push', '/list'],
      ['replace', '/home'],
    ] as const)(
      'gives the entry of a %s its place',
      async (method, previous) => {
        await goBack()
        history[method]('/done', {}, { ignoreBlocker: true })
        answers[0]!(true)
        await settle()
        expect(window.location.pathname).toBe('/done')
        expect(history.location.pathname).toBe('/done')

        await goBack()
        expect(window.location.pathname).toBe(previous)
        answers[1]!(true)
        await vi.waitUntil(() => window.location.pathname === '/done')
        expect(history.location.pathname).toBe('/done')
        expect(actions).toEqual([{ type: method.toUpperCase() }])
      },
    )

    test('knows the entry to which the browser has returned', async () => {
      await goBack()
      answers[0]!(true)
      // The browser is on its way back.
      await Promise.resolve()
      history.replace('/form?saved', {}, { ignoreBlocker: true })
      await vi.waitUntil(() => window.location.pathname === '/form')

      history.push('/done', {}, { ignoreBlocker: true })
      history.flush()
      await goBack()
      expect(window.location.pathname).toBe('/form')
      answers[1]!(true)
      await vi.waitUntil(() => window.location.pathname === '/done')
      expect(history.location.pathname).toBe('/done')
    })
  })
})

test('navigations that wait for a blocker follow each other', async () => {
  history = createBrowserHistory()
  history.push('/list')
  history.flush()
  const unblock = history.block({
    enableBeforeUnload: false,
    blockerFn: async () => false,
  })
  // The page of a record goes to its first tab.
  history.push('/record')
  history.replace('/record/letters')
  await vi.waitUntil(() => window.location.pathname === '/record/letters')

  unblock()
  const subscriber = vi.fn()
  history.subscribe(({ action, location }) =>
    subscriber(action.type, location.pathname),
  )
  await goBack()
  expect(subscriber.mock.calls).toEqual([['BACK', '/list']])
})
