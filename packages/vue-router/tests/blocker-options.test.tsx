import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import {
  Block,
  RouterProvider,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useNavigate,
  useRouter,
} from '../src'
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
  Page: () => any,
  options?: Pick<RouterOptions<any, any>, 'InnerWrap' | 'rewrite'>,
) {
  // `Page` may call hooks.
  const PageComponent = Vue.defineComponent({
    setup() {
      const page = Page()
      return () => page
    },
  })
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <>
        <h1>Index</h1>
        <PageComponent />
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
  render(<RouterProvider router={router} />)
  await screen.findByText('Index')
  return router
}

/** Leaves the page as soon as it is mounted. */
const Leave = Vue.defineComponent(() => {
  const navigate = useNavigate()
  Vue.onMounted(() => navigate({ to: '/other' }))
  return () => null
})

/** Whether the browser asks before it leaves the document. */
function asksBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

test('Block shows its children the blocked navigation', async () => {
  const router = await setup(() => (
    <Block shouldBlockFn={() => true} withResolver>
      {({ status, current, next, action, proceed, reset }: any) =>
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
      {(resolver: any) => (
        <button onClick={resolver.proceed}>{resolver.next?.pathname}</button>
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
      {({ proceed }: any) =>
        proceed && <button onClick={proceed}>Leave {props.name}</button>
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
      {({ action, current, next, proceed, reset }: any) =>
        proceed && (
          <>
            <p>
              {action} from {current.pathname} to {next.pathname}
            </p>
            <button onClick={reset}>Stay</button>
            <button onClick={proceed}>Leave</button>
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
      {({ status }: any) => <p>{status}</p>}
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
  const Page = Vue.defineComponent(() => {
    const isDirty = Vue.ref(true)
    const resolver = useBlocker({
      shouldBlockFn: () => isDirty.value,
      get disabled() {
        return !isDirty.value
      },
      withResolver: true,
    })
    const leave = async () => {
      isDirty.value = false
      await save()
      resolver.value.proceed!()
    }
    return () =>
      resolver.value.proceed && <button onClick={leave}>Save and leave</button>
  })
  const router = await setup(() => <Page />)
  void router.navigate({ to: '/other' })
  await fireEvent.click(await screen.findByText('Save and leave'))
  await screen.findByText('Other')
})

test('the dialog of a component that stays closes when the page is left', async () => {
  const router = await setup(() => null, {
    InnerWrap: Vue.defineComponent((_, { slots }) => () => (
      <>
        <Block shouldBlockFn={() => true} withResolver>
          {({ status, proceed }: any) => (
            <button onClick={proceed}>{status}</button>
          )}
        </Block>
        {slots.default?.()}
      </>
    )) as any,
  })
  void router.navigate({ to: '/other' })
  await fireEvent.click(await screen.findByText('blocked'))
  await screen.findByText('Other')
  screen.getByText('idle')
})

test('a blocker that was off while the one before it decided is asked', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const disabled = Vue.ref(false)
  const router = await setup(() => {
    useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
    })
    useBlocker({
      shouldBlockFn: () => true,
      get disabled() {
        return disabled.value
      },
    })
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  disabled.value = true
  await Vue.nextTick()
  disabled.value = false
  await Vue.nextTick()
  answer!(false)
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Index')
})

test('a blocker that is gone when the one before it has decided is not asked', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const isDirty = Vue.ref(true)
  const Page = Vue.defineComponent(() => () => (
    <>
      <Block
        shouldBlockFn={() => new Promise((resolve) => (answer = resolve))}
      />
      {isDirty.value && <Block shouldBlockFn={() => true} />}
    </>
  ))
  const router = await setup(() => <Page />)
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  isDirty.value = false
  await Vue.nextTick()
  answer!(false)
  await screen.findByText('Other')
})

test('a blocker that is switched off while it decides opens its dialog', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const disabled = Vue.ref(false)
  const Page = Vue.defineComponent(() => {
    const resolver = useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
      get disabled() {
        return disabled.value
      },
      withResolver: true,
    })
    return () =>
      resolver.value.proceed && (
        <button onClick={resolver.value.proceed}>Leave</button>
      )
  })
  const router = await setup(() => <Page />)
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  disabled.value = true
  await Vue.nextTick()
  answer!(true)
  await fireEvent.click(await screen.findByText('Leave'))
  await screen.findByText('Other')
})

test('a blocker that is gone when it has decided leaves the visitor alone', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const router = await setup(() => {
    useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
      withResolver: true,
    })
  })
  void router.navigate({ to: '/unknown' as any })
  await vi.waitFor(() => expect(answer).toBeDefined())
  await router.navigate({ to: '/other', ignoreBlocker: true })
  await screen.findByText('Other')
  answer!(true)
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Other')
})

test.each<[string, () => () => any]>([
  [
    'its blocker has been switched off',
    () => {
      const isDirty = Vue.ref(true)
      useBlocker({
        shouldBlockFn: () => true,
        get disabled() {
          return !isDirty.value
        },
      })
      return () =>
        isDirty.value ? (
          <button onClick={() => (isDirty.value = false)}>Save</button>
        ) : (
          <Leave />
        )
    },
  ],
  [
    'its blocker lets everything pass',
    () => {
      const isDirty = Vue.ref(true)
      useBlocker({ shouldBlockFn: () => isDirty.value })
      return () =>
        isDirty.value ? (
          <button onClick={() => (isDirty.value = false)}>Save</button>
        ) : (
          <Leave />
        )
    },
  ],
  [
    'its blocker is gone',
    () => {
      const isDirty = Vue.ref(true)
      return () =>
        isDirty.value ? (
          <Block shouldBlockFn={() => true}>
            <button onClick={() => (isDirty.value = false)}>Save</button>
          </Block>
        ) : (
          <Leave />
        )
    },
  ],
])('a saved page can navigate as soon as %s', async (_name, pageSetup) => {
  const Page = Vue.defineComponent(pageSetup)
  await setup(() => <Page />)
  await fireEvent.click(screen.getByText('Save'))
  await screen.findByText('Other')
})

test('the browser does not ask after the blocker has been switched off', async () => {
  const isDirty = Vue.ref(true)
  await setup(() => {
    useBlocker({
      shouldBlockFn: () => true,
      get disabled() {
        return !isDirty.value
      },
    })
  })
  expect(asksBeforeUnload()).toBe(true)
  isDirty.value = false
  expect(asksBeforeUnload()).toBe(false)
})

test('Block shows other children as they are', async () => {
  await setup(() => (
    <Block shouldBlockFn={() => true}>
      <p>Text</p>
    </Block>
  ))
  screen.getByText('Text')
})

test.each<[string, boolean, boolean, () => any]>([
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
    '<Block condition> of a template',
    true,
    true,
    () => <Block {...{ condition: '' }} />,
  ],
  [
    '<Block condition disabled />',
    false,
    false,
    () => <Block condition {...{ disabled: true }} />,
  ],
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

test('children can be a prop', async () => {
  await setup(() => (
    <Block
      shouldBlockFn={() => true}
      withResolver
      children={({ status }) => <p>{status}</p>}
    />
  ))
  screen.getByText('idle')
})

test('a watcher navigates after the blocker has been switched off', async () => {
  const isDirty = Vue.ref(true)
  await setup(() => {
    const router = useRouter()
    Vue.watch(isDirty, () => void router.navigate({ to: '/other' }), {
      flush: 'post',
    })
    useBlocker({
      shouldBlockFn: () => true,
      get disabled() {
        return !isDirty.value
      },
    })
  })
  isDirty.value = false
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
