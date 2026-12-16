import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { hover, idle } from '@tanstack/react-router/triggers'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: new URLSearchParams(location.search).has('defaults')
    ? { code: idle(), data: hover() }
    : undefined,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('app')!).render(
  <RouterProvider router={router} />,
)
