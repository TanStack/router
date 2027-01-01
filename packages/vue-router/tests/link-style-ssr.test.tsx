import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, test, vi } from 'vitest'
import {
  Link,
  RouterContextProvider,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

test('preserves selected state props and styling during SSR', async () => {
  const active = vi.fn(() => ({
    class: ['selected', [{ 'active-object': true, hidden: false }]],
    style: { color: 'blue' },
    title: 'selected',
  }))
  const unused = vi.fn(() => ({ class: 'unused' }))
  const root = createRootRoute({
    component: () =>
      Vue.h(Vue.Fragment, [
        Vue.h(
          Link,
          {
            to: '/',
            class: 'base',
            style: { color: 'red', marginTop: '2px' },
            activeProps: active,
            inactiveProps: unused,
          },
          () => 'Active',
        ),
        Vue.h(
          Link,
          {
            to: '/other',
            activeProps: unused,
            inactiveProps: { class: { idle: true }, 'data-state': 'idle' },
          },
          () => 'Inactive',
        ),
        Vue.h(Link, { to: '/' }, () => 'Default'),
        Vue.h(Link, { to: '/', activeProps: {} }, () => 'Empty'),
      ]),
  })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/' }),
      createRoute({ getParentRoute: () => root, path: '/other' }),
    ]),
    history,
    isServer: true,
  })
  try {
    await router.load()
    const html = await renderToString(
      Vue.createSSRApp(() => Vue.h(RouterProvider, { router })),
    )
    const container = document.createElement('div')
    container.innerHTML = html
    const links = container.querySelectorAll('a')
    expect(links).toHaveLength(4)
    expect([...links[0]!.classList]).toEqual([
      'base',
      'selected',
      'active-object',
    ])
    expect(links[0]!.style.color).toBe('blue')
    expect(links[0]!.style.marginTop).toBe('2px')
    expect(links[0]!.getAttribute('title')).toBe('selected')
    expect(links[1]!.className).toBe('idle')
    expect(links[1]!.getAttribute('data-state')).toBe('idle')
    expect(links[2]!.className).toBe('active')
    expect(links[3]!.className).toBe('')
    expect(active).toHaveBeenCalledWith()
    expect(unused).not.toHaveBeenCalled()
  } finally {
    history.destroy()
  }
})

test('leaves out an undefined class and style', async () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
  })
  const html = await renderToString(
    Vue.h(RouterContextProvider, { router }, () =>
      Vue.h(
        Link,
        { to: '/other', class: undefined, style: undefined },
        () => 'Other',
      ),
    ),
  )
  expect(html).toContain('<a href="/other">Other</a>')
})

test.each([false, true])(
  'a disabled Link keeps the role that it is given (server: %s)',
  async (server) => {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
      isServer: server,
    })
    const app = Vue.createSSRApp(() => (
      <RouterContextProvider router={router}>
        <Link to="/" disabled>
          Plain
        </Link>
        <Link to="/" disabled role="menuitem">
          Item
        </Link>
        <Link to="/" disabled activeProps={{ role: 'tab' }}>
          Tab
        </Link>
        <Link to="/" disabled role={undefined}>
          Undefined
        </Link>
      </RouterContextProvider>
    ))
    const container = document.createElement('div')
    if (server) {
      container.innerHTML = await renderToString(app)
    } else {
      app.mount(container)
    }
    const links = [...container.querySelectorAll('a')]
    expect(links.map((link) => link.getAttribute('role'))).toEqual([
      'link',
      'menuitem',
      'tab',
      'link',
    ])
    if (!server) {
      app.unmount()
    }
    router.history.destroy()
  },
)
