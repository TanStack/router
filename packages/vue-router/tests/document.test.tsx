// @module-tag process
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { cleanup, render } from '@testing-library/vue'
import { _renderTags } from '@tanstack/router-core'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import {
  Asset,
  Body,
  HeadContent,
  Html,
  Outlet,
  RouterProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { RouterClient } from '../src/ssr/RouterClient'
import { RouterServer } from '../src/ssr/RouterServer'
import { renderRouterToString } from '../src/ssr/renderRouterToString'
import type { AnyRouter, RootRouteOptions } from '../src'

const App = Vue.defineComponent({
  props: { router: { type: Object as () => AnyRouter, required: true } },
  setup: (props) => () => <RouterProvider router={props.router} />,
})

const RootDocument = () => (
  <Html>
    <head>
      <HeadContent />
    </head>
    <Body>
      <Outlet />
      <Scripts />
    </Body>
  </Html>
)

/** Like a template with comments and conditions. */
const TemplateDocument = () => (
  <Html>
    {Vue.createCommentVNode('The tags of the routes')}
    <head>
      {null}
      <>
        <HeadContent />
      </>
    </head>
    {Vue.createCommentVNode('The page')}
    <Body>
      <Outlet />
      <Scripts />
    </Body>
  </Html>
)

/** Like a layout component that gets the page as its slot. */
const SlotDocument = () => (
  <Html>
    <head>{[[<HeadContent />]]}</head>
    {[
      <Body>
        <Outlet />
        <Scripts />
      </Body>,
    ]}
  </Html>
)

const lifecycle: Array<string> = []

const Counter = Vue.defineComponent({
  setup() {
    // Vue warns when the browser gets another one than the server.
    const id = Vue.useId()
    const count = Vue.ref(0)
    lifecycle.push('setup')
    Vue.onMounted(() => lifecycle.push('mounted'))
    Vue.onUnmounted(() => lifecycle.push('unmounted'))
    return () => (
      <button id={id} onClick={() => count.value++}>
        count {count.value}
      </button>
    )
  },
})

function createTestRouter(component: () => Vue.VNode, isServer: boolean) {
  const rootRoute = createRootRoute({
    head: () => ({
      meta: [{ title: 'Root' }, { name: 'description', content: 'root' }],
      links: [{ rel: 'icon', href: '/favicon.ico' }],
    }),
    scripts: () => [{ src: '/client.js', type: 'module' }],
    component,
  })
  const firstRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    head: () => ({
      meta: [{ title: 'First' }, { name: 'description', content: 'first' }],
    }),
    component: () => (
      <main>
        First page <Counter />
      </main>
    ),
  })
  const secondRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/second',
    head: () => ({
      meta: [{ title: 'Second' }, { name: 'description', content: 'second' }],
    }),
    component: () => <main>Second page</main>,
  })
  return createRouter({
    routeTree: rootRoute.addChildren([firstRoute, secondRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer,
  })
}

/** A router with a single page. */
function createPageRouter(options: RootRouteOptions, isServer: boolean) {
  const rootRoute = createRootRoute(options)
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <main>Page</main>,
  })
  return createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer,
  })
}

async function renderDocument(router: AnyRouter, component: Vue.Component) {
  attachRouterServerSsrUtils({ router, manifest: undefined })
  await router.load()
  await router.serverSsr!.dehydrate()
  const browserWindow = window
  vi.stubGlobal('window', undefined)
  try {
    const response = await renderRouterToString({
      router,
      responseHeaders: new Headers(),
      App: component,
    })
    return await response.text()
  } finally {
    vi.stubGlobal('window', browserWindow)
  }
}

/** Shows a document like a browser, which runs its inline scripts. */
function openDocument(html: string) {
  document.documentElement.innerHTML = html.replace(
    /^.*?<html[^>]*>|<\/html>$/gs,
    '',
  )
  const currentScript = vi.spyOn(document, 'currentScript', 'get')
  for (const script of [...document.scripts]) {
    if (!script.src) {
      currentScript.mockReturnValue(script)
      window.eval(script.textContent)
    }
  }
  currentScript.mockRestore()
  return document.querySelector('#__app')!
}

const withoutHashes = (html: string) =>
  html.replace(/ data-tsr-tag="-?\d+"/g, '')

/** The document head, without the comments of Vue. */
const headHtml = () =>
  withoutHashes(document.head.innerHTML.replace(/<!--.*?-->/g, ''))

const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

let warn: ReturnType<typeof vi.spyOn>
let error: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  lifecycle.length = 0
  warn = vi.spyOn(console, 'warn')
  error = vi.spyOn(console, 'error')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.documentElement.innerHTML = '<head></head><body></body>'
})

test.each([
  ['an own document', RootDocument, App, App],
  ['a document from a template', TemplateDocument, App, App],
  ['a document with lists', SlotDocument, App, App],
  ['the app of RouterServer', RootDocument, RouterServer, RouterClient],
] as Array<[string, () => Vue.VNode, Vue.Component<any>, Vue.Component<any>]>)(
  'the browser takes over %s once',
  async (_name, component, ServerApp, ClientApp) => {
    const html = await renderDocument(
      createTestRouter(component, true),
      ServerApp,
    )
    lifecycle.length = 0
    const container = openDocument(html)
    const elements = [...document.querySelectorAll('*')]
    expect(headHtml()).toBe(
      '<title>First</title><meta name="description" content="first"><link rel="icon" href="/favicon.ico">',
    )

    const router = createTestRouter(component, false)
    if (ClientApp !== RouterClient) {
      await hydrate(router)
    }
    const app = Vue.createSSRApp(ClientApp, { router })
    app.mount(container)
    await settled()
    // Nothing was rendered twice.
    expect(lifecycle).toEqual(['setup', 'mounted'])
    expect([...document.querySelectorAll('*')]).toEqual(elements)
    elements.forEach((element) => expect(element.isConnected).toBe(true))
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()

    const button = container.querySelector('button')!
    button.click()
    await Vue.nextTick()
    expect(button.textContent).toBe('count 1')

    await router.navigate({ to: '/second' })
    await settled()
    expect(container.querySelector('main')!.textContent).toBe('Second page')
    expect(document.title).toBe('Second')
    expect(headHtml()).toBe(
      '<title>Second</title><link rel="icon" href="/favicon.ico"><meta name="description" content="second">',
    )
    expect(document.scripts).toHaveLength(1)
    app.unmount()
  },
)

async function takeOver(component: () => Vue.VNode) {
  const html = await renderDocument(createTestRouter(component, true), App)
  lifecycle.length = 0
  const container = openDocument(html)
  const router = createTestRouter(component, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  return {
    app,
    container,
    router,
    mount: () => {
      app.mount(container)
      return settled()
    },
  }
}

test('other elements of the head stay as the server has rendered them', async () => {
  const Document = () => (
    <Html>
      <head>
        <meta {...{ charset: 'utf-8' }} />
        {['a', 'b'].map((name) => (
          <meta name={name} />
        ))}
        <script innerHTML={'document.body.append("run ")'} />
        <HeadContent />
      </head>
      <Body>
        <Outlet />
      </Body>
    </Html>
  )
  const { app, mount, router } = await takeOver(Document)
  const elements = [...document.head.children]
  expect(elements).toHaveLength(7)
  document.body.append(' ')
  const { textContent } = document.body
  await mount()
  // The title is the first one now.
  expect(new Set(document.head.children)).toEqual(new Set(elements))
  await router.navigate({ to: '/second' })
  await settled()
  expect(document.title).toBe('Second')
  expect(document.head.children).toHaveLength(7)
  expect(document.body.textContent).toBe(
    textContent.replace('First page count 0', 'Second page'),
  )
  app.unmount()
})

test('the browser replaces the tags that it renders differently', async () => {
  let theme = 'light'
  const options: RootRouteOptions = {
    head: () => ({
      meta: [
        { title: theme },
        { name: 'theme-color', content: theme },
        { name: 'robots', content: 'all' },
      ],
    }),
    scripts: () => [
      { type: 'application/json', id: 'theme', children: `"${theme}"` },
      { children: 'window.theme = 1' },
    ],
    component: () => (
      <Html>
        <head>
          <link rel="icon" href="/icon" />
          <HeadContent />
        </head>
        <Body>
          <Outlet />
          <Scripts />
        </Body>
      </Html>
    ),
  }
  const container = openDocument(
    await renderDocument(createPageRouter(options, true), App),
  )
  const kept = document.querySelectorAll('[rel=icon], [name=robots]')
  expect(kept).toHaveLength(2)
  const scripts = [...document.scripts].filter((script) => !script.type)

  theme = 'dark'
  const router = createPageRouter(options, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  app.mount(container)
  await settled()
  expect(document.title).toBe('dark')
  expect(document.querySelectorAll('title')).toHaveLength(1)
  const tags = () =>
    [...document.querySelectorAll('meta, link, script[type]')]
      .map((element) => withoutHashes(element.outerHTML))
      .sort()
  expect(tags()).toEqual([
    '<link rel="icon" href="/icon">',
    '<meta name="robots" content="all">',
    '<meta name="theme-color" content="dark">',
    '<script type="application/json" id="theme">"dark"</script>',
  ])
  kept.forEach((element) => expect(element.isConnected).toBe(true))
  scripts.forEach((script) => expect(script.isConnected).toBe(true))
  expect(warn).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()

  theme = 'blue'
  await router.invalidate()
  await settled()
  expect(tags()).toEqual([
    '<link rel="icon" href="/icon">',
    '<meta name="robots" content="all">',
    '<meta name="theme-color" content="blue">',
    '<script type="application/json" id="theme">"blue"</script>',
  ])
  app.unmount()
  expect(tags()).toEqual(['<link rel="icon" href="/icon">'])
})

test('an Asset takes over the element of the server', async () => {
  const visible = Vue.ref(true)
  const { app, container, mount } = await takeOver(() => (
    <Html>
      <head>
        <HeadContent />
      </head>
      <Body>
        {visible.value && <Asset tag="meta" attrs={{ name: 'asset' }} />}
        <Outlet />
      </Body>
    </Html>
  ))
  const asset = container.querySelector('[name=asset]')
  expect(asset).not.toBeNull()
  await mount()
  expect([...document.querySelectorAll('[name=asset]')]).toEqual([asset])
  visible.value = false
  await Vue.nextTick()
  expect(document.querySelector('[name=asset]')).toBeNull()
  app.unmount()
})

test('an error view that replaces the document keeps its styles', async () => {
  let fails = false
  const options: RootRouteOptions = {
    beforeLoad: () => {
      if (fails) {
        throw new Error('broken')
      }
    },
    head: () => ({ links: [{ rel: 'stylesheet', href: '/app.css' }] }),
    component: RootDocument,
    errorComponent: () => <main>Error</main>,
  }
  const container = openDocument(
    await renderDocument(createPageRouter(options, true), App),
  )
  const styles = document.querySelector('[rel=stylesheet]')!
  const router = createPageRouter(options, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  app.mount(container)
  await settled()
  for (const text of ['Error', 'Page', 'Error', 'Page']) {
    fails = text === 'Error'
    await router.invalidate()
    await settled()
    expect(container.querySelector('main')!.textContent).toBe(text)
    expect(document.querySelectorAll('[rel=stylesheet]')).toHaveLength(1)
    expect(styles.isConnected).toBe(true)
  }
  app.unmount()
})

/** Clicks and navigates to see that the page works. */
async function usePage(router: AnyRouter, container: Element) {
  const button = container.querySelector('button')!
  button.click()
  await Vue.nextTick()
  expect(button.textContent).toBe('count 1')
  await router.navigate({ to: '/second' })
  await settled()
  expect(container.querySelector('main')!.textContent).toBe('Second page')
}

test('a component can render the head', async () => {
  const Head = () => (
    <head>
      <HeadContent />
    </head>
  )
  const { app, container, mount, router } = await takeOver(() => (
    <Html>
      <Head />
      <Body>
        <Outlet />
      </Body>
    </Html>
  ))
  await mount()
  expect(lifecycle).toEqual(['setup', 'mounted'])
  await usePage(router, container)
  app.unmount()
})

test('a component can add tags to the head', async () => {
  const unread = Vue.ref(1)
  const Favicon = Vue.defineComponent({
    setup: () => () =>
      unread.value && <link rel="icon" href={`/unread-${unread.value}.png`} />,
  })
  const { app, container, mount, router } = await takeOver(() => (
    <Html>
      <head>
        <HeadContent />
        <Favicon />
      </head>
      <Body>
        <Outlet />
      </Body>
    </Html>
  ))
  // The last one counts.
  const icon = () =>
    [...document.head.querySelectorAll('[rel=icon]')].at(-1)!.outerHTML
  await mount()
  expect(container.querySelector('link')).toBeNull()
  for (const count of [2, 0, 3]) {
    unread.value = count
    await Vue.nextTick()
    expect(icon()).toBe(
      count
        ? `<link rel="icon" href="/unread-${count}.png">`
        : '<link rel="icon" href="/unread-1.png">',
    )
  }
  await usePage(router, container)
  app.unmount()
  expect(icon()).toBe('<link rel="icon" href="/unread-1.png">')
})

test('scripts of the server can insert others next to themselves', async () => {
  const options: RootRouteOptions = {
    scripts: () => [
      {
        children: `{
          const script = document.createElement('script')
          script.src = '/inserted.js'
          document.currentScript.before(script)
        }`,
      },
      { src: '/last.js' },
    ],
    component: () => (
      <Html>
        <head />
        <Body>
          <Scripts />
        </Body>
      </Html>
    ),
  }
  const container = openDocument(
    await renderDocument(createPageRouter(options, true), App),
  )
  const page = container.querySelector('div')!
  const html = page.innerHTML
  const scripts = [...document.scripts]
  expect(scripts.flatMap((script) => script.getAttribute('src') ?? [])).toEqual(
    ['/inserted.js', '/last.js'],
  )
  const router = createPageRouter(options, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  app.mount(container)
  await settled()
  expect(page.innerHTML).toBe(html)
  scripts.forEach((script) => expect(script.isConnected).toBe(true))
  expect(error).not.toHaveBeenCalled()
  app.unmount()
})

test('the browser takes over a page without a document', async () => {
  const Page = () => (
    <>
      <HeadContent />
      <Outlet />
      <Scripts />
    </>
  )
  const serverRouter = createTestRouter(Page, true)
  attachRouterServerSsrUtils({ router: serverRouter, manifest: undefined })
  await serverRouter.load()
  await serverRouter.serverSsr!.dehydrate()
  const page = await renderToString(
    Vue.createSSRApp(App, { router: serverRouter }),
  )
  lifecycle.length = 0
  const container = openDocument(
    `<html><head><title>static</title></head><body><div id="__app">${page}</div></body></html>`,
  )
  const selector = 'meta, link, main, script'
  const elements = [...document.querySelectorAll(selector)]
  expect(elements).toHaveLength(4)

  const router = createTestRouter(Page, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  app.mount(container)
  await settled()
  expect(lifecycle).toEqual(['setup', 'mounted'])
  expect([...document.querySelectorAll(selector)]).toEqual(elements)
  elements.forEach((element) => expect(element.isConnected).toBe(true))
  expect(document.title).toBe('First')
  expect(warn).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()

  await usePage(router, container)
  expect(document.title).toBe('Second')
  expect(document.querySelectorAll('meta')).toHaveLength(1)
  app.unmount()
  expect(document.querySelectorAll(selector)).toHaveLength(0)
  expect(document.title).toBe('static')
})

test('tags stay in the document while their component is replaced', async () => {
  const version = Vue.ref(0)
  const { app, mount } = await takeOver(() => (
    <Html>
      <head>
        <HeadContent key={version.value} />
      </head>
      <Body>
        <Outlet />
      </Body>
    </Html>
  ))
  await mount()
  const elements = [...document.head.children]
  expect(elements).toHaveLength(3)
  version.value++
  await settled()
  expect([...document.head.children]).toEqual(elements)
  elements.forEach((element) => expect(element.isConnected).toBe(true))
  app.unmount()
})

test('attributes of the document', async () => {
  const theme = Vue.ref('dark')
  const changeTheme = () => (theme.value = 'light')
  const Document = () => (
    <Html {...{ lang: 'en' }}>
      <head>
        <HeadContent />
      </head>
      <Body {...{ class: theme.value, onClick: changeTheme }}>
        <Outlet />
      </Body>
    </Html>
  )
  const html = await renderDocument(createTestRouter(Document, true), App)
  expect(html).toContain('<html lang="en">')
  expect(html).toContain('<body class="dark">')
  const container = openDocument(html)
  const router = createTestRouter(Document, false)
  await hydrate(router)
  const app = Vue.createSSRApp(App, { router })
  app.mount(container)
  await settled()
  // The elements of the document have them already.
  expect(container.innerHTML).not.toMatch(/class|lang/)

  const page = container.querySelector('main')!
  page.click()
  await Vue.nextTick()
  expect(theme.value).toBe('light')
  expect(page.closest('.light')).not.toBeNull()
  app.unmount()
})

test('the scripts of every page run', async () => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <HeadContent />
        <Outlet />
        <Scripts />
      </>
    ),
  })
  const pages = ['first', 'second'].map((page) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: page,
      head: () => ({ scripts: [{ src: `/${page}-head.js` }] }),
      scripts: () => [{ src: `/${page}.js` }],
      component: () => <main>{page} page</main>,
    }),
  )
  const router = createRouter({
    routeTree: rootRoute.addChildren(pages),
    history: createMemoryHistory({ initialEntries: ['/first'] }),
  })
  const sources = () =>
    [...document.scripts].flatMap((script) => script.getAttribute('src') ?? [])
  await router.load()
  render(<RouterProvider router={router} />)
  await settled()
  expect(sources()).toEqual(['/first-head.js', '/first.js'])

  await router.navigate({ to: '/second' } as any)
  await settled()
  expect(sources()).toEqual(['/second-head.js', '/second.js'])
})

test('a script finds the elements of its page', async () => {
  const createPageRoute = (page: string) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: page,
      scripts: () => [
        {
          children: `document.body.title += document.querySelector('main').textContent + '/* ${page} */;'`,
        },
      ],
      component: () => <main>{page} page</main>,
    })
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Scripts />
        <Outlet />
      </>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren(['first', 'second'].map(createPageRoute)),
    history: createMemoryHistory({ initialEntries: ['/first'] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  await settled()
  await router.navigate({ to: '/second' } as any)
  await settled()
  expect(document.body.title).toBe(
    'first page/* first */;second page/* second */;',
  )
  document.body.title = ''
})

test('a router of the browser leaves the tags of the page around it', async () => {
  document.head.innerHTML = _renderTags([
    { tag: 'title', children: 'Shop' },
    { tag: 'meta', attrs: { name: 'description', content: 'Shop' } },
  ])
  const rendered = [...document.head.children]
  const router = createRouter({
    routeTree: createRootRoute({
      head: () => ({
        meta: [{ title: 'Chat' }, { name: 'description', content: 'Shop' }],
      }),
      component: HeadContent,
    }),
    history: createMemoryHistory(),
  })
  await router.load()
  const { unmount } = render(<RouterProvider router={router} />)
  await settled()
  expect(document.title).toBe('Chat')
  expect(document.head.children).toHaveLength(4)
  unmount()
  expect([...document.head.children]).toEqual(rendered)
  expect(document.title).toBe('Shop')
})

// The last test, because Vue logs only the first mismatch of a document.
test('a component around the body can render a list', async () => {
  warn.mockImplementation(() => {})
  error.mockImplementation(() => {})
  const Provider = Vue.defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default!(),
  })
  const { app, container, mount, router } = await takeOver(() => (
    <Html>
      <head>
        <HeadContent />
      </head>
      <Provider>
        <Body>
          <Outlet />
        </Body>
      </Provider>
    </Html>
  ))
  await mount()
  await usePage(router, container)
  expect(document.title).toBe('Second')
  app.unmount()
})
