import {
  Show,
  Suspense,
  batch,
  createEffect,
  createResource,
  createSignal,
  startTransition,
} from 'solid-js'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import {
  Block,
  Navigate,
  RouterProvider,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
} from '../src'
import type { JSX } from 'solid-js'
import type { RouterHistory, RouterOptions } from '../src'

let history: RouterHistory

beforeEach(() => {
  history = createBrowserHistory()
})

afterEach(() => {
  cleanup()
  history.destroy()
  window.history.replaceState(null, '', '/')
})

async function setup(
  Page: () => JSX.Element,
  options?: Pick<RouterOptions<any, any>, 'InnerWrap' | 'rewrite'>,
) {
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <>
        <h1>Index</h1>
        <Page />
      </>
    ),
  })
  const otherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
    component: () => <h1>Other</h1>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, otherRoute]),
    history,
    ...options,
  })
  render(() => <RouterProvider router={router} />)
  await screen.findByText('Index')
  return router
}

/** Whether the browser asks before it leaves the document. */
function asksBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

test('Block shows its children the blocked navigation', async () => {
  const router = await setup(() => (
    <Block shouldBlockFn={() => true} withResolver>
      {({ status, current, next, action, proceed, reset }) =>
        status === 'blocked' ? (
          <>
            <p>
              {action} from {current.pathname} to {next.pathname}
            </p>
            <button onClick={reset}>Stay</button>
            <button onClick={proceed}>Leave</button>
          </>
        ) : (
          <p>Nothing is blocked</p>
        )
      }
    </Block>
  ))
  screen.getByText('Nothing is blocked')

  void router.navigate({ to: '/other' })
  await screen.findByText('PUSH from / to /other')
  fireEvent.click(screen.getByText('Stay'))
  await screen.findByText('Nothing is blocked')
  expect(window.location.pathname).toBe('/')

  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('Leave'))
  await screen.findByText('Other')
  expect(window.location.pathname).toBe('/other')
})

test('the last one of two blocked navigations counts', async () => {
  const router = await setup(() => (
    <Block shouldBlockFn={() => true} withResolver>
      {(resolver) => (
        <button onClick={() => resolver.proceed!()}>
          {resolver.next?.pathname}
        </button>
      )}
    </Block>
  ))
  void router.navigate({ to: '/unknown' as any })
  await screen.findByText('/unknown')
  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('/other'))
  await screen.findByText('Other')
})

test('a blocker goes with its component', async () => {
  const router = await setup(() => <Block shouldBlockFn={() => true} />)
  await router.navigate({ to: '/other', ignoreBlocker: true })
  await screen.findByText('Other')
  expect(asksBeforeUnload()).toBe(false)
  await router.navigate({ to: '/' })
  await screen.findByText('Index')
})

test('two blockers ask one after the other', async () => {
  const Confirm = (props: { name: string }) => (
    <Block shouldBlockFn={() => true} withResolver>
      {({ proceed }) =>
        proceed && <button onClick={() => proceed()}>Leave {props.name}</button>
      }
    </Block>
  )
  const router = await setup(() => (
    <>
      <Confirm name="layout" />
      <Confirm name="page" />
    </>
  ))
  void router.navigate({ to: '/other' })
  await fireEvent.click(await screen.findByText('Leave layout'))
  await fireEvent.click(await screen.findByText('Leave page'))
  await screen.findByText('Other')
})

test('a blocker asks when the visitor goes back', async () => {
  const router = await setup(() => (
    <Block shouldBlockFn={() => true} withResolver>
      {({ action, current, next, proceed, reset }) =>
        proceed && (
          <>
            <p>
              {action} from {current.pathname} to {next.pathname}
            </p>
            <button onClick={() => reset()}>Stay</button>
            <button onClick={() => proceed()}>Leave</button>
          </>
        )
      }
    </Block>
  ))
  await router.navigate({ to: '/other', ignoreBlocker: true })
  await screen.findByText('Other')
  await router.navigate({ to: '/' })
  await screen.findByText('Index')

  window.history.back()
  await screen.findByText('BACK from / to /other')
  await fireEvent.click(screen.getByText('Stay'))
  await vi.waitFor(() => expect(window.location.pathname).toBe('/'))
  screen.getByText('Index')

  window.history.back()
  await fireEvent.click(await screen.findByText('Leave'))
  await screen.findByText('Other')
  expect(window.location.pathname).toBe('/other')
})

test('an open dialog goes with its page', async () => {
  const router = await setup(() => (
    <Block shouldBlockFn={() => true} withResolver>
      {({ status }) => <p>{status}</p>}
    </Block>
  ))
  void router.navigate({ to: '/unknown' as any })
  await screen.findByText('blocked')
  await router.navigate({ to: '/other', ignoreBlocker: true })
  await screen.findByText('Other')
  await router.navigate({ to: '/' })
  await screen.findByText('idle')
})

test('a blocked page can save, switch its blocker off and then leave', async () => {
  const save = () => new Promise((resolve) => setTimeout(resolve, 20))
  const router = await setup(() => {
    const [isDirty, setIsDirty] = createSignal(true)
    const resolver = useBlocker({
      shouldBlockFn: () => isDirty(),
      get disabled() {
        return !isDirty()
      },
      withResolver: true,
    })
    const leave = async () => {
      setIsDirty(false)
      await save()
      resolver().proceed!()
    }
    return (
      <Show when={resolver().proceed}>
        <button onClick={leave}>Save and leave</button>
      </Show>
    )
  })
  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('Save and leave'))
  await screen.findByText('Other')
})

test('the dialog of a component that stays closes when the page is left', async () => {
  const router = await setup(() => null, {
    InnerWrap: (props) => (
      <>
        <Block shouldBlockFn={() => true} withResolver>
          {({ status, proceed }) => <button onClick={proceed}>{status}</button>}
        </Block>
        {props.children}
      </>
    ),
  })
  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('blocked'))
  await screen.findByText('Other')
  screen.getByText('idle')
})

test('a blocker that was off while the one before it decided is asked', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const [disabled, setDisabled] = createSignal(false)
  const router = await setup(() => {
    useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
    })
    useBlocker({
      shouldBlockFn: () => true,
      get disabled() {
        return disabled()
      },
    })
    return null
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  setDisabled(true)
  setDisabled(false)
  answer!(false)
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Index')
})

test('a blocker that is gone when the one before it has decided is not asked', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const [isDirty, setIsDirty] = createSignal(true)
  const router = await setup(() => (
    <>
      <Block
        shouldBlockFn={() => new Promise((resolve) => (answer = resolve))}
      />
      <Show when={isDirty()}>
        <Block shouldBlockFn={() => true} />
      </Show>
    </>
  ))
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  setIsDirty(false)
  answer!(false)
  await screen.findByText('Other')
})

test('a blocker that is switched off while it decides opens its dialog', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const [disabled, setDisabled] = createSignal(false)
  const router = await setup(() => {
    const resolver = useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
      get disabled() {
        return disabled()
      },
      withResolver: true,
    })
    return (
      <Show when={resolver().proceed}>
        <button onClick={() => resolver().proceed!()}>Leave</button>
      </Show>
    )
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  setDisabled(true)
  answer!(true)
  fireEvent.click(await screen.findByText('Leave'))
  await screen.findByText('Other')
})

test('a blocker that is gone when it has decided leaves the visitor alone', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const router = await setup(() => {
    useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
      withResolver: true,
    })
    return null
  })
  void router.navigate({ to: '/unknown' as any })
  await vi.waitFor(() => expect(answer).toBeDefined())
  await router.navigate({ to: '/other', ignoreBlocker: true })
  await screen.findByText('Other')
  answer!(true)
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Other')
})

test.each<[string, () => JSX.Element]>([
  [
    'its blocker has been switched off',
    () => {
      const [isDirty, setIsDirty] = createSignal(true)
      useBlocker({
        shouldBlockFn: () => true,
        get disabled() {
          return !isDirty()
        },
      })
      return (
        <Show when={isDirty()} fallback={<Navigate to="/other" />}>
          <button onClick={() => setIsDirty(false)}>Save</button>
        </Show>
      )
    },
  ],
  [
    'its blocker lets everything pass',
    () => {
      const [isDirty, setIsDirty] = createSignal(true)
      useBlocker({ shouldBlockFn: () => isDirty() })
      return (
        <Show when={isDirty()} fallback={<Navigate to="/other" />}>
          <button onClick={() => setIsDirty(false)}>Save</button>
        </Show>
      )
    },
  ],
  [
    'its blocker is gone',
    () => {
      const [isDirty, setIsDirty] = createSignal(true)
      return (
        <Show when={isDirty()} fallback={<Navigate to="/other" />}>
          <Block shouldBlockFn={() => true}>
            <button onClick={() => setIsDirty(false)}>Save</button>
          </Block>
        </Show>
      )
    },
  ],
])('a saved page can navigate as soon as %s', async (_name, Page) => {
  await setup(Page)
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('Other')
})

test('a blocker is asked while a transition prepares what replaces its component', async () => {
  const [isSaved, setIsSaved] = createSignal(false)
  let load: ((text: string) => void) | undefined
  const Summary = () => {
    const [text] = createResource(
      () => new Promise<string>((resolve) => (load = resolve)),
    )
    return <p>{text()}</p>
  }
  const Form = () => {
    useBlocker({ shouldBlockFn: () => true })
    return <p>Form</p>
  }
  // A call instead of an element: that is how Solid's production build treats
  // every component. Its cleanups belong to what it is a part of.
  const router = await setup(() => (
    <Suspense>{isSaved() ? <Summary /> : Form()}</Suspense>
  ))
  const transition = startTransition(() => setIsSaved(true))
  await vi.waitFor(() => expect(load).toBeDefined())
  void router.navigate({ to: '/other' })
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Form')
  expect(asksBeforeUnload()).toBe(true)

  load!('Summary')
  await transition
  await screen.findByText('Summary')
  expect(asksBeforeUnload()).toBe(false)
  void router.navigate({ to: '/other' })
  await screen.findByText('Other')
})

test('the browser does not ask after the blocker has been switched off', async () => {
  const asks: Array<boolean> = []
  const [isDirty, setIsDirty] = createSignal(true)
  await setup(() => {
    createEffect(() => {
      isDirty()
      asks.push(asksBeforeUnload())
    })
    useBlocker({
      shouldBlockFn: () => true,
      get disabled() {
        return !isDirty()
      },
    })
    return null
  })
  expect(asksBeforeUnload()).toBe(true)
  asks.length = 0
  setIsDirty(false)
  expect(asks).toEqual([false])
})

test('Block shows other children as they are', async () => {
  await setup(() => (
    <Block shouldBlockFn={() => true}>
      <p>Text</p>
    </Block>
  ))
  screen.getByText('Text')
})

test.each<[string, boolean, boolean, () => JSX.Element]>([
  ['useBlocker()', true, true, () => void useBlocker()],
  ['useBlocker(yes)', true, true, () => void useBlocker(() => true)],
  ['useBlocker(no)', false, true, () => void useBlocker(() => false)],
  [
    'useBlocker(yes, false)',
    false,
    false,
    () => void useBlocker(() => true, false),
  ],
  ['useBlocker({})', true, true, () => void useBlocker({})],
  [
    'useBlocker({ condition: false })',
    false,
    false,
    () => void useBlocker({ condition: false }),
  ],
  [
    'useBlocker({ blockerFn: no })',
    false,
    true,
    () => void useBlocker({ blockerFn: () => false }),
  ],
  [
    '<Block blockerFn={yes} />',
    true,
    true,
    () => <Block blockerFn={() => true} />,
  ],
  [
    '<Block blockerFn={no} />',
    false,
    true,
    () => <Block blockerFn={() => false} />,
  ],
  [
    '<Block blockerFn={yes} condition={false} />',
    false,
    false,
    () => <Block blockerFn={() => true} condition={false} />,
  ],
  ['<Block condition />', true, true, () => <Block condition />],
  [
    '<Block condition={false} />',
    false,
    false,
    () => <Block condition={false} />,
  ],
])(
  'the deprecated %s blocks a navigation: %s, a reload: %s',
  async (_name, blocks, asks, Page) => {
    const router = await setup(Page)
    expect(asksBeforeUnload()).toBe(asks)
    void router.navigate({ to: '/other' })
    if (blocks) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      screen.getByText('Index')
    } else {
      await screen.findByText('Other')
    }
  },
)

test('a deprecated condition can change together with a navigation', async () => {
  const [isDirty, setIsDirty] = createSignal(true)
  const router = await setup(() => (
    <Block blockerFn={() => true} condition={isDirty()} />
  ))
  batch(() => {
    setIsDirty(false)
    void router.navigate({ to: '/other' })
  })
  await screen.findByText('Other')
})

test.each([
  [undefined, true],
  [true, true],
  [false, false],
  [() => true, true],
  [() => false, false],
])('enableBeforeUnload: %s', async (enableBeforeUnload, asks) => {
  await setup(() => {
    useBlocker({ shouldBlockFn: () => false, enableBeforeUnload })
    return null
  })
  expect(asksBeforeUnload()).toBe(asks)
})

test('shouldBlockFn gets the locations that the routes see', async () => {
  let next: any
  const router = await setup(
    () => {
      useBlocker({
        shouldBlockFn: (args) => {
          next = args.next
          return false
        },
      })
      return null
    },
    {
      rewrite: {
        input: ({ url }) => {
          url.searchParams.set('lang', url.pathname.slice(1, 3))
          url.pathname = url.pathname.slice(3)
          return url
        },
        output: ({ url }) => {
          url.pathname = `/en${url.pathname}`
          return url
        },
      },
    },
  )
  void router.navigate({ to: '/other', search: { page: 2 } as any })
  await screen.findByText('Other')
  expect(next).toEqual({
    routeId: '/other',
    fullPath: '/other',
    pathname: '/other',
    params: {},
    search: { page: 2, lang: 'en' },
  })
})
