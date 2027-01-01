import { createMemoryHistory } from '@tanstack/history'
import { expect, onTestFinished, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

test('a guard can redirect relative to a route of another branch', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => warn.mockRestore())
  const root = new BaseRootRoute({})
  const settings = new BaseRoute({
    getParentRoute: () => root,
    path: 'settings',
  })
  const profile = new BaseRoute({
    getParentRoute: () => settings,
    path: 'profile',
  })
  const account = new BaseRoute({
    getParentRoute: () => root,
    path: 'account',
    beforeLoad: () => {
      throw settings.redirect({ to: './profile' })
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([settings.addChildren([profile]), account]),
    history: createMemoryHistory({ initialEntries: ['/account'] }),
  })
  await router.load()
  expect(router.state.location.pathname).toBe('/settings/profile')
  expect(warn).not.toHaveBeenCalled()
})
