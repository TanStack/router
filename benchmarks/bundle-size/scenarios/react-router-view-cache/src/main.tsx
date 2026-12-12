import ReactDOM from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet({ prerender: viewCachePrerender() }),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const rootElement = document.getElementById('app')
if (!rootElement) {
  throw new Error('Root element `#app` not found')
}
if (!rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(<RouterProvider router={router} />)
}
