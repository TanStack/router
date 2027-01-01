import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { AnyRouteMatch } from '../src'

type Hook = 'onEnter' | 'onStay' | 'onLeave'

afterEach(() => {
  vi.unstubAllGlobals()
})

function setup(options: {
  initialEntry: string
  isServer?: boolean
  parentLoader?: () => unknown
  onHook?: (event: string) => void
}) {
  const events: Array<string> = []
  const hooks = (name: string) => {
    const hook = (type: Hook) => (match: AnyRouteMatch) => {
      const event = `${type}:${name}`
      events.push(`${event}:${match.loaderData ?? ''}`)
      options.onHook?.(event)
    }
    return {
      onEnter: hook('onEnter'),
      onStay: hook('onStay'),
      onLeave: hook('onLeave'),
    } as any
  }
  const root = new BaseRootRoute({})
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: '/parent',
    loader: options.parentLoader,
    errorComponent: {},
    ...hooks('parent'),
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    ...hooks('child'),
  })
  const page = (name: string) =>
    new BaseRoute({
      getParentRoute: () => root,
      path: `/${name}`,
      ...hooks(name),
    })
  const router = createTestRouter({
    routeTree: root.addChildren([
      parent.addChildren([child]),
      page('other'),
      page('final'),
    ]),
    history: createMemoryHistory({ initialEntries: [options.initialEntry] }),
    isServer: options.isServer,
  })
  return { router, events }
}

test.each([
  ['onLeave', '/parent/child', '/other'],
  ['onEnter', '/other', '/parent/child'],
  ['onStay', '/parent/child', '/parent/child?again=1'],
] as const)(
  'a navigation started by %s ends the remaining hooks of its load',
  async (hook, from, to) => {
    let navigation: Promise<void> | undefined
    const { router, events } = setup({
      initialEntry: from,
      onHook: (event) => {
        if (event === `${hook}:parent` && !navigation) {
          navigation = router.navigate({ to: '/final' } as any)
        }
      },
    })
    await router.load()
    events.length = 0
    navigation = undefined

    router.history.push(to)
    await router.load()
    await navigation
    expect(router.state.location.pathname).toBe('/final')
    // The page of the replaced load was already published, so it is left.
    expect(events).toEqual(
      {
        onLeave: ['onLeave:parent:', 'onLeave:other:', 'onEnter:final:'],
        onEnter: [
          'onLeave:other:',
          'onEnter:parent:',
          'onLeave:parent:',
          'onLeave:child:',
          'onEnter:final:',
        ],
        onStay: [
          'onStay:parent:',
          'onLeave:parent:',
          'onLeave:child:',
          'onEnter:final:',
        ],
      }[hook],
    )
  },
)

test.each([
  ['onLeave', '/parent/child', '/other'],
  ['onEnter', '/other', '/parent/child'],
  ['onStay', '/parent/child', '/parent/child?again=1'],
] as const)(
  'an error in %s stops neither the other hooks nor the navigation',
  async (hook, from, to) => {
    const error = new Error(`${hook} failed`)
    const uncaught: Array<unknown> = []
    const onError = (event: ErrorEvent) => {
      event.preventDefault()
      uncaught.push(event.error)
    }
    window.addEventListener('error', onError)
    onTestFinished(() => window.removeEventListener('error', onError))
    let fails = false
    const { router, events } = setup({
      initialEntry: from,
      onHook: (event) => {
        if (fails && event === `${hook}:parent`) {
          throw error
        }
      },
    })
    await router.load()
    events.length = 0
    fails = true
    for (const type of [
      'onLoad',
      'onBeforeRouteMount',
      'onResolved',
    ] as const) {
      router.subscribe(type, () => events.push(type))
    }

    router.history.push(to)
    await router.load()

    expect(router.state.status).toBe('idle')
    expect(router.state.resolvedLocation?.href).toBe(to)
    expect(events).toEqual([
      ...{
        onLeave: ['onLeave:parent:', 'onLeave:child:', 'onEnter:other:'],
        onEnter: ['onLeave:other:', 'onEnter:parent:', 'onEnter:child:'],
        onStay: ['onStay:parent:', 'onStay:child:'],
      }[hook],
      'onLoad',
      'onBeforeRouteMount',
      'onResolved',
    ])
    expect(uncaught).toEqual([error])
  },
)

test('a match below a failure is entered once it shows', async () => {
  let fails = true
  const { router, events } = setup({
    initialEntry: '/parent/child',
    parentLoader: () => {
      if (fails) {
        throw new Error('parent failed')
      }
      return 'parent data'
    },
  })
  await router.load()
  expect(events).toEqual(['onEnter:parent:'])

  fails = false
  events.length = 0
  // Marks the failed match as pending before the next load commits.
  await router.invalidate({ forcePending: true })
  expect(events).toEqual(['onStay:parent:parent data', 'onEnter:child:'])

  events.length = 0
  await router.navigate({ to: '/other' } as any)
  expect(events).toEqual([
    'onLeave:parent:parent data',
    'onLeave:child:',
    'onEnter:other:',
  ])
})

test('onLeave receives the data of the latest background refresh', async () => {
  let calls = 0
  const { router, events } = setup({
    initialEntry: '/parent/child',
    parentLoader: () => `data ${++calls}`,
  })
  await router.load()
  await router.invalidate()
  await expect.poll(() => router.state.matches[1]!.loaderData).toBe('data 2')
  events.length = 0
  await router.navigate({ to: '/other' } as any)
  expect(events).toEqual([
    'onLeave:parent:data 2',
    'onLeave:child:',
    'onEnter:other:',
  ])
})

test('a page from the server was entered there', async () => {
  const server = setup({
    initialEntry: '/parent/child',
    isServer: true,
    parentLoader: () => 'server data',
  })
  vi.stubGlobal(
    '$_TSR',
    await dehydrateToBootstrap(server.router, { routes: {} }),
  )
  const { router, events } = setup({
    initialEntry: '/parent/child',
    parentLoader: () => 'client data',
  })
  await hydrate(router)
  await router.navigate({ to: '/parent' } as any)
  expect(events).toEqual(['onLeave:child:', 'onStay:parent:server data'])
})
