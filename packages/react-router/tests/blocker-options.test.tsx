import {
  Activity,
  StrictMode,
  Suspense,
  startTransition,
  use,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react'
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  Block,
  Navigate,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useNavigate,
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
  Page: () => React.ReactNode,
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
  render(<RouterProvider router={router} />)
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
      {({ proceed }) =>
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
      {({ action, current, next, proceed, reset }) =>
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

test('a blocker asks once in strict mode', async () => {
  const shouldBlockFn = vi.fn(() => true)
  const router = await setup(
    () => (
      <Block shouldBlockFn={shouldBlockFn} withResolver>
        {({ proceed }) => proceed && <button onClick={proceed}>Leave</button>}
      </Block>
    ),
    { InnerWrap: StrictMode as any },
  )
  expect(asksBeforeUnload()).toBe(true)
  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('Leave'))
  await screen.findByText('Other')
  expect(shouldBlockFn).toHaveBeenCalledTimes(1)
  expect(asksBeforeUnload()).toBe(false)
})

test('a blocker pauses while its component is hidden', async () => {
  const router = await setup(() => {
    const [mode, setMode] = useState<'visible' | 'hidden'>('visible')
    return (
      <>
        <button onClick={() => setMode('hidden')}>Hide</button>
        <button onClick={() => setMode('visible')}>Show</button>
        <Activity mode={mode}>
          <Block shouldBlockFn={() => true} />
        </Activity>
      </>
    )
  })
  expect(asksBeforeUnload()).toBe(true)
  fireEvent.click(screen.getByText('Hide'))
  expect(asksBeforeUnload()).toBe(false)
  fireEvent.click(screen.getByText('Show'))
  expect(asksBeforeUnload()).toBe(true)
  fireEvent.click(screen.getByText('Hide'))
  void router.navigate({ to: '/other' })
  await screen.findByText('Other')
})

test('a blocker works as soon as its component is on screen', async () => {
  let open!: () => void
  await setup(() => {
    const [isOpen, setIsOpen] = useState(false)
    open = () => startTransition(() => setIsOpen(true))
    return isOpen && <Block shouldBlockFn={() => true}>Form</Block>
  })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  onTestFinished(() => void vi.unstubAllGlobals())
  const asks = new Promise<boolean>((resolve) => {
    // Its callback runs before the next task of React.
    const observer = new MutationObserver(() => {
      observer.disconnect()
      resolve(asksBeforeUnload())
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  open()
  expect(await asks).toBe(true)
})

test('a blocker stays while a fallback hides its component', async () => {
  let find!: (result: string) => void
  const results = new Promise<string>((resolve) => (find = resolve))
  const shouldBlockFn = vi.fn(() => false)
  const Form = () => {
    const [isSearching, setIsSearching] = useState(false)
    useBlocker({ shouldBlockFn })
    return (
      <>
        <button onClick={() => setIsSearching(true)}>Search</button>
        {isSearching && <p>{use(results)}</p>}
      </>
    )
  }
  const router = await setup(() => (
    <Suspense fallback="Searching">
      <Form />
    </Suspense>
  ))
  await act(async () => fireEvent.click(screen.getByText('Search')))
  screen.getByText('Searching')
  expect(asksBeforeUnload()).toBe(true)

  await act(async () => find('Found'))
  screen.getByText('Found')
  void router.navigate({ to: '/other' })
  await screen.findByText('Other')
  expect(shouldBlockFn).toHaveBeenCalledTimes(1)
  expect(asksBeforeUnload()).toBe(false)
})

test('a blocked page can save, switch its blocker off and then leave', async () => {
  const save = () => new Promise((resolve) => setTimeout(resolve, 20))
  const router = await setup(() => {
    const [isDirty, setIsDirty] = useState(true)
    const { proceed } = useBlocker({
      shouldBlockFn: () => isDirty,
      disabled: !isDirty,
      withResolver: true,
    })
    const leave = async () => {
      setIsDirty(false)
      await save()
      proceed!()
    }
    return proceed && <button onClick={leave}>Save and leave</button>
  })
  void router.navigate({ to: '/other' })
  fireEvent.click(await screen.findByText('Save and leave'))
  await screen.findByText('Other')
})

test('the dialog of a component that stays closes when the page is left', async () => {
  const router = await setup(() => null, {
    InnerWrap: ({ children }) => (
      <>
        <Block shouldBlockFn={() => true} withResolver>
          {({ status, proceed }) => <button onClick={proceed}>{status}</button>}
        </Block>
        {children}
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
  const router = await setup(() => {
    const [disabled, setDisabled] = useState(false)
    useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
    })
    useBlocker({ shouldBlockFn: () => true, disabled })
    return (
      <button onClick={() => setDisabled(!disabled)}>
        {disabled ? 'Off' : 'On'}
      </button>
    )
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  fireEvent.click(screen.getByText('On'))
  fireEvent.click(screen.getByText('Off'))
  screen.getByText('On')
  answer!(false)
  await new Promise((resolve) => setTimeout(resolve, 20))
  screen.getByText('Index')
})

test('a blocker that is gone when the one before it has decided is not asked', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const router = await setup(() => {
    const [isDirty, setIsDirty] = useState(true)
    return (
      <>
        <Block
          shouldBlockFn={() => new Promise((resolve) => (answer = resolve))}
        />
        {isDirty && <Block shouldBlockFn={() => true} />}
        <button onClick={() => setIsDirty(false)}>Save</button>
      </>
    )
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  fireEvent.click(screen.getByText('Save'))
  answer!(false)
  await screen.findByText('Other')
})

test('a blocker that is switched off while it decides opens its dialog', async () => {
  let answer: ((blocks: boolean) => void) | undefined
  const router = await setup(() => {
    const [disabled, setDisabled] = useState(false)
    const { proceed } = useBlocker({
      shouldBlockFn: () => new Promise((resolve) => (answer = resolve)),
      disabled,
      withResolver: true,
    })
    return proceed ? (
      <button onClick={proceed}>Leave</button>
    ) : (
      <button onClick={() => setDisabled(true)}>Switch off</button>
    )
  })
  void router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(answer).toBeDefined())
  fireEvent.click(screen.getByText('Switch off'))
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

test.each([
  [
    'its blocker has been switched off',
    () => {
      const [isDirty, setIsDirty] = useState(true)
      useBlocker({ shouldBlockFn: () => true, disabled: !isDirty })
      return isDirty ? (
        <button onClick={() => setIsDirty(false)}>Save</button>
      ) : (
        <Navigate to="/other" />
      )
    },
  ],
  [
    'its blocker lets everything pass',
    () => {
      const [isDirty, setIsDirty] = useState(true)
      useBlocker({ shouldBlockFn: () => isDirty })
      return isDirty ? (
        <button onClick={() => setIsDirty(false)}>Save</button>
      ) : (
        <Navigate to="/other" />
      )
    },
  ],
  [
    'its blocker is gone',
    () => {
      const [isDirty, setIsDirty] = useState(true)
      return isDirty ? (
        <Block shouldBlockFn={() => true}>
          <button onClick={() => setIsDirty(false)}>Save</button>
        </Block>
      ) : (
        <Navigate to="/other" />
      )
    },
  ],
])('a saved page can navigate as soon as %s', async (_name, Page) => {
  await setup(Page)
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('Other')
})

test('the browser does not ask after the blocker has been switched off', async () => {
  let asks: boolean | undefined
  await setup(() => {
    const [isDirty, setIsDirty] = useState(true)
    useBlocker({ shouldBlockFn: () => true, disabled: !isDirty })
    useLayoutEffect(() => {
      asks = asksBeforeUnload()
    }, [isDirty])
    return <button onClick={() => setIsDirty(false)}>Save</button>
  })
  expect(asksBeforeUnload()).toBe(true)
  fireEvent.click(screen.getByText('Save'))
  expect(asks).toBe(false)
})

test('a blocker follows its router to another history', async () => {
  const router = await setup(() => {
    const [count, setCount] = useState(0)
    useBlocker({ shouldBlockFn: () => true })
    return <button onClick={() => setCount(count + 1)}>{count}</button>
  })
  const other = createMemoryHistory({ initialEntries: ['/'] })
  router.update({ ...router.options, history: other })
  fireEvent.click(screen.getByText('0'))
  screen.getByText('1')
  expect(asksBeforeUnload()).toBe(false)
  void router.navigate({ to: '/other' })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(other.location.pathname).toBe('/')
})

test('Block shows other children as they are', async () => {
  await setup(() => (
    <Block shouldBlockFn={() => true}>
      <p>Text</p>
    </Block>
  ))
  screen.getByText('Text')
})

test('Block shows nothing for an empty condition', async () => {
  await setup(() => <Block shouldBlockFn={() => true}>{0}</Block>)
  expect(document.body.textContent).toBe('Index')
})

test.each([
  ['an effect', useEffect],
  ['a layout effect', useLayoutEffect],
])(
  'a navigation in %s is blocked while the options are a new object',
  async (_name, useAnyEffect) => {
    const shouldBlockFn = () => true
    const Redirect = () => {
      const navigate = useNavigate()
      useAnyEffect(() => void navigate({ to: '/other' }), [navigate])
      return <p>Redirect</p>
    }
    await setup(() => {
      const [redirects, setRedirects] = useState(false)
      useBlocker({ shouldBlockFn })
      return redirects ? (
        <Redirect />
      ) : (
        <button onClick={() => setRedirects(true)}>Start</button>
      )
    })
    fireEvent.click(screen.getByText('Start'))
    screen.getByText('Redirect')
    await new Promise((resolve) => setTimeout(resolve, 20))
    screen.getByText('Index')
  },
)

test.each<[string, boolean, boolean, () => React.ReactNode]>([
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

test('shouldBlockFn gets the location behind a mask', async () => {
  let next: any
  const router = await setup(() => {
    useBlocker({
      shouldBlockFn: (args) => {
        next = args.next
        return false
      },
    })
    return null
  })
  void router.navigate({
    to: '/other',
    search: { page: 2 } as any,
    mask: { to: '/', search: { dialog: true } as any },
  })
  await screen.findByText('Other')
  expect(window.location.search).toBe('?dialog=true')
  expect(next).toMatchObject({ pathname: '/other', search: { page: 2 } })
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
