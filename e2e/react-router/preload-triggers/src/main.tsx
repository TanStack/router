import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'
import { routeTree } from './routeTree.gen'

declare global {
  interface Window {
    productMarks: Array<string>
  }
}

// Playwright's clock stubs the Performance entry buffer.
window.productMarks = []

const router = createRouter({
  routeTree,
  defaultPreloadPlan: new URLSearchParams(location.search).has('defaults')
    ? preloadPlan({ code: idle(), data: hover() })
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
