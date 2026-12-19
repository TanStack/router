import { RouterProvider, createRouter } from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { bench } from '../../shared/bench-client.ts'
import '../../shared/styles.css'
import { routeTree } from './routeTree.gen'
import { nextVisit } from './visits.ts'

const router = createRouter({
  routeTree,
  defaultGcTime: 0,
  defaultPreloadDelay: 0,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

bench.install(router, nextVisit)
createRoot(document.getElementById('app')!).render(
  <RouterProvider router={router} />,
)
