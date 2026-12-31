import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { ViewTransitionOptions } from '../src'

const browser = document as any

function setup(options: {
  typesSupported: boolean
  defaultViewTransition?: boolean | ViewTransitionOptions
}) {
  const startViewTransition = vi.fn((argument: any) => ({
    updateCallbackDone: (argument.update ?? argument)(),
  }))
  browser.startViewTransition = startViewTransition
  vi.stubGlobal('CSS', { supports: () => options.typesSupported })

  const root = new BaseRootRoute({})
  const page = (path: string) =>
    new BaseRoute({ getParentRoute: () => root, path })
  const router = createTestRouter({
    routeTree: root.addChildren([page('/'), page('/page')]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultViewTransition: options.defaultViewTransition,
  })
  return { router, startViewTransition }
}

afterEach(() => {
  delete browser.startViewTransition
  vi.unstubAllGlobals()
})

describe.each([true, false])(
  'the browser knows transition types: %s',
  (typesSupported) => {
    test.each([{ types: ['slide', 'fast'] }, { types: [] }])(
      'passes $types',
      async ({ types }) => {
        const { router, startViewTransition } = setup({ typesSupported })
        await router.load()

        await router.navigate({ to: '/page', viewTransition: { types } })

        expect(startViewTransition).toHaveBeenCalledExactlyOnceWith(
          typesSupported
            ? { update: expect.any(Function), types }
            : expect.any(Function),
        )
        expect(router.state.location.pathname).toBe('/page')
      },
    )

    test('a function that returns false skips the transition', async () => {
      const types = vi.fn(() => false as const)
      const { router, startViewTransition } = setup({
        typesSupported,
        defaultViewTransition: { types },
      })
      await router.load()
      types.mockClear()

      await router.navigate({ to: '/page' })

      expect(types).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ pathChanged: true, hashChanged: false }),
      )
      expect(startViewTransition).not.toHaveBeenCalled()
      expect(router.state.matches.at(-1)?.pathname).toBe('/page')
    })
  },
)

test('a navigation can opt out of the default transition', async () => {
  const { router, startViewTransition } = setup({
    typesSupported: true,
    defaultViewTransition: true,
  })
  await router.load()
  startViewTransition.mockClear()

  await router.navigate({ to: '/page', viewTransition: false })
  expect(startViewTransition).not.toHaveBeenCalled()

  await router.navigate({ to: '/' })
  expect(startViewTransition).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
  )
})

// Not documented, but many apps do this to add their own work.
test('an app can wrap the function that starts the transition', async () => {
  const { router, startViewTransition } = setup({ typesSupported: true })
  await router.load()
  const start = router.startViewTransition
  const wrapped = vi.fn((update: () => Promise<void>) => start(update))
  router.startViewTransition = wrapped
  const types = vi.fn(() => ['slide'])

  await router.navigate({ to: '/page', viewTransition: { types } })

  expect(wrapped).toHaveBeenCalledOnce()
  expect(types).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ pathChanged: true, hashChanged: false }),
  )
  expect(startViewTransition).toHaveBeenCalledExactlyOnceWith({
    update: expect.any(Function),
    types: ['slide'],
  })
  expect(router.state.matches.at(-1)?.pathname).toBe('/page')
})
