import { RouterProvider, createRouter } from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { bench } from '../../shared/bench-client.ts'
import '../../shared/styles.css'
import { routeTree } from './routeTree.gen'

const router = createRouter({ routeTree, defaultGcTime: 0 })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

bench.install(router)
createRoot(document.getElementById('app')!).render(
  <RouterProvider router={router} />,
)
