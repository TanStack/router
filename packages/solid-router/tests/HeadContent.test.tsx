import {
  Suspense,
  createResource,
  createSignal,
  startTransition,
} from 'solid-js'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@solidjs/testing-library'
import {
  _getHeadTags,
  _renderTags,
  createControlledPromise,
} from '@tanstack/router-core'
import {
  Asset,
  HeadContent,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import type { AnyRouter } from '../src'

afterEach(() => {
  cleanup()
  document.head.innerHTML = ''
})

const elements = () => [...document.head.children]

const elementsHtml = () =>
  elements().map(({ outerHTML }) =>
    outerHTML.replace(/ data-tsr-tag="-?\d+"/, ''),
  )

/** What the server renders into the head for the page of a router. */
const renderHead = (router: AnyRouter) =>
  _renderTags(
    _getHeadTags(
      router.stores.published.get(),
      undefined,
      router.options.ssr?.nonce,
      undefined,
    ),
  )

function createTestRouter(headOf: (page: string) => any) {
  const rootRoute = createRootRoute({
    head: () => ({
      meta: [{ title: 'Root' }, { name: 'description', content: 'root' }],
      links: [{ rel: 'icon', href: '/favicon.ico' }],
    }),
    component: () => (
      <>
        <HeadContent />
        <Outlet />
      </>
    ),
  })
  const pages = ['first', 'second'].map((page) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: page,
      head: () => headOf(page),
      component: () => <main>{page} page</main>,
    }),
  )
  return createRouter({
    routeTree: rootRoute.addChildren(pages),
    history: createMemoryHistory({ initialEntries: ['/first'] }),
  })
}

test('the browser takes over the tags of the server', async () => {
  const router = createTestRouter((page) => ({
    meta: [
      { title: page },
      { name: 'description', content: page },
      { 'script:ld+json': { name: page } },
    ],
    styles: [{ children: `.${page} > p {}`, media: 'print' }],
  }))
  router.options.ssr = { nonce: 'n' }
  router.ssr = { manifest: undefined }
  await router.load()
  document.head.innerHTML = renderHead(router)
  const rendered = elements()
  expect(rendered).toHaveLength(6)

  render(() => <RouterProvider router={router} />)
  await screen.findByText('first page')
  expect(elements()).toHaveLength(6)
  rendered.forEach((element) => expect(element.isConnected).toBe(true))

  await router.navigate({ to: '/second' } as any)
  await screen.findByText('second page')
  expect(elementsHtml().sort()).toEqual([
    '<link rel="icon" href="/favicon.ico" nonce="n">',
    '<meta name="description" content="second" nonce="n">',
    '<meta property="csp-nonce" content="n" nonce="n">',
    '<script type="application/ld+json">{"name":"second"}</script>',
    '<style media="print" nonce="n">.second > p {}</style>',
    '<title>second</title>',
  ])
  // What both pages have stays the same element.
  expect(elements()).toContain(
    rendered.find((element) => element.matches('[rel=icon]')),
  )
})

test('the browser replaces the tags that it renders differently', async () => {
  let theme = 'light'
  const router = createTestRouter(() => ({
    meta: [{ title: theme }, { name: 'theme-color', content: theme }],
  }))
  router.ssr = { manifest: undefined }
  await router.load()
  document.head.innerHTML =
    '<meta name="theme-color" content="static">' + renderHead(router)
  const icon = document.head.querySelector('[rel=icon]')
  theme = 'dark'
  await router.invalidate()

  render(() => <RouterProvider router={router} />)
  await screen.findByText('first page')
  const tagsOf = (value: string) => [
    `<title>${value}</title>`,
    '<meta name="theme-color" content="static">',
    '<meta name="description" content="root">',
    '<link rel="icon" href="/favicon.ico">',
    `<meta name="theme-color" content="${value}">`,
  ]
  expect(elementsHtml()).toEqual(tagsOf('dark'))
  expect(elements()).toContain(icon)

  theme = 'blue'
  await router.invalidate()
  expect(elementsHtml()).toEqual(tagsOf('blue'))
})

test('the tags of a page count more than static ones', async () => {
  document.head.innerHTML =
    '<title>App</title><meta name="description" content="App">'
  const router = createTestRouter((page) => ({ meta: [{ title: page }] }))
  await router.load()
  const { unmount } = render(() => <RouterProvider router={router} />)
  await screen.findByText('first page')
  expect(document.title).toBe('first')
  await router.navigate({ to: '/second' } as any)
  expect(document.title).toBe('second')
  unmount()
  expect(document.head.innerHTML).toBe(
    '<title>App</title><meta name="description" content="App">',
  )
})

test('the tags change together with the page', async () => {
  const data = createControlledPromise<string>()
  const router = createTestRouter((page) => ({ meta: [{ title: page }] }))
  ;(router.routesByPath as any)['/second'].update({
    component: () => {
      const [text] = createResource(() => data)
      return <main>second page {text()}</main>
    },
  })
  await router.load()
  render(() => <RouterProvider router={router} />)
  await screen.findByText('first page')

  const shown = new Set<string>()
  const observer = new MutationObserver(() => {
    shown.add(
      `${document.title}: ${document.querySelector('main')?.textContent ?? ''}`,
    )
  })
  observer.observe(document, { childList: true, subtree: true })
  void router.navigate({ to: '/second' } as any)
  await new Promise((resolve) => setTimeout(resolve, 20))
  data.resolve('with data')
  await screen.findByText('second page with data')
  observer.disconnect()
  expect([...shown]).toEqual(['second: ', 'second: second page with data'])
})

test('a tag stays while a transition prepares what replaces its component', async () => {
  const [isReady, setReady] = createSignal(false)
  const data = createControlledPromise<string>()
  // A call instead of an element: that is how Solid's production build treats
  // every component. Its cleanups belong to what it is a part of.
  const Draft = () => Asset({ tag: 'meta', attrs: { name: 'draft' } })
  const Loaded = () => {
    const [text] = createResource(() => data)
    return <p>{text()}</p>
  }
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <Suspense>{isReady() ? <Loaded /> : Draft()}</Suspense>,
    }),
    history: createMemoryHistory(),
  })
  render(() => <RouterProvider router={router} />)
  const draft = await vi.waitUntil(() => document.querySelector('[name=draft]'))

  const transition = startTransition(() => setReady(true))
  await new Promise((resolve) => setTimeout(resolve))
  expect(document.querySelector('[name=draft]')).toBe(draft)
  data.resolve('Loaded')
  await transition
  expect(await screen.findByText('Loaded')).toBeInTheDocument()
  expect(document.querySelector('[name=draft]')).toBeNull()
})

test('links and scripts report that they have loaded', async () => {
  const onLoad = vi.fn()
  const router = createTestRouter((page) => ({
    links: [{ rel: 'preload', as: 'image', href: `/${page}.png`, onLoad }],
    scripts: [{ src: `/${page}.js`, onLoad }],
  }))
  await router.load()
  render(() => <RouterProvider router={router} />)
  await screen.findByText('first page')
  for (const selector of ['[href="/first.png"]', '[src="/first.js"]']) {
    document.head.querySelector(selector)!.dispatchEvent(new Event('load'))
  }
  expect(onLoad).toHaveBeenCalledTimes(2)
})
