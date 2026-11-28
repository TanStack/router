/** Apps with two routers on one page: the app's router in `#app` and a widget's in `#widget`, each with `/`. */
import type { TargetFramework } from '../route-app'

export const hosts = [
  { bundler: 'vite', target: 'react' },
  { bundler: 'vite', target: 'solid' },
  { bundler: 'vite', target: 'vue' },
  { bundler: 'rsbuild', target: 'react' },
  { bundler: 'rsbuild', target: 'solid' },
  { bundler: 'rsbuild', target: 'vue' },
] as const

/** How a component reads a loader's data (`useLoaderData()` gives a value, an accessor or a ref). */
export const read: Record<TargetFramework, string> = {
  react: '',
  solid: '()',
  vue: '.value',
}

const frameworkImport: Record<TargetFramework, string> = {
  react: `import { createRoot } from 'react-dom/client'`,
  solid: `import { render } from 'solid-js/web'`,
  vue: `import { createApp } from 'vue'`,
}

export const mount: Record<
  TargetFramework,
  (element: string, router: string) => string
> = {
  react: (element, router) =>
    `createRoot(${element}).render(<RouterProvider router={${router}} />)`,
  solid: (element, router) =>
    `render(() => <RouterProvider router={${router}} />, ${element})`,
  vue: (element, router) =>
    `createApp({ setup: () => () => <RouterProvider router={${router}} /> }).mount(${element})`,
}

export const widgetElement = `const element = document.createElement('div')
element.id = 'widget'
document.body.append(element)`

/** The app's file-based router and a widget's code router (memory history), its `/` lazy or eager. */
export const twoRouters = (
  target: TargetFramework,
  widget: 'lazy' | 'eager',
  order: 'widget-last' | 'widget-first',
) => {
  const widgetRoute =
    widget === 'lazy'
      ? `const widgetIndex = createRoute({ getParentRoute: () => widgetRoot, path: '/' }).lazy(() => import('./widget.lazy').then((m) => m.Route))`
      : `const widgetIndex = createRoute({ getParentRoute: () => widgetRoot, path: '/', loader: () => 'widget data', component: () => <p>Widget {widgetIndex.useLoaderData()${read[target]}}</p> })`
  const app = `const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router`
  const widgetPart = `const widgetRoot = createRootRoute()
${widgetRoute}
const widget = createRouter({
  routeTree: widgetRoot.addChildren([widgetIndex]),
  history: createMemoryHistory({ initialEntries: ['/'] }),
})
;(window as any).__WIDGET_ROUTER__ = widget`
  return `${frameworkImport[target]}
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/${target}-router'
import { routeTree } from './routeTree.gen'
${order === 'widget-first' ? `${widgetPart}\n${app}` : `${app}\n${widgetPart}`}
${widgetElement}
${mount[target]("document.getElementById('app')!", 'router')}
${mount[target]('element', 'widget')}
`
}

/** Two file-based routers of `routes/` and `widget-routes/`, each compiled by a plugin instance of its own. */
export const twoTrees = (target: TargetFramework) => `${frameworkImport[target]}
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/${target}-router'
import { routeTree } from './routeTree.gen'
import { routeTree as widgetTree } from './widgetTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
const widget = createRouter({
  routeTree: widgetTree,
  history: createMemoryHistory({ initialEntries: ['/'] }),
})
;(window as any).__WIDGET_ROUTER__ = widget
${widgetElement}
${mount[target]("document.getElementById('app')!", 'router')}
${mount[target]('element', 'widget')}
`

export const widgetTree = {
  routesDirectory: 'widget-routes',
  generatedRouteTree: 'widgetTree.gen.ts',
}

/** A route file at `/` whose loader names `version`; with `counter`, loader runs count in `globalThis[counter]`. */
export const loaderRoute = (
  target: TargetFramework,
  version: string,
  name = 'Page',
  counter?: string,
) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
  loader: () => ${counter ? `{ ;(globalThis as any).${counter} = ((globalThis as any).${counter} ?? 0) + 1; return '${version}' }` : `'${version}'`},
  component: ${name},
})
function ${name}() {
  const data = Route.useLoaderData()
  return <p>{data${read[target]}}</p>
}
`

export const lazyFile = (
  target: TargetFramework,
  text: string,
  name = 'Page',
) =>
  `import { createLazyFileRoute } from '@tanstack/${target}-router'
export const Route = createLazyFileRoute('/')({ component: ${name} })
function ${name}() {
  return <p>${text}</p>
}
`

export const emptyRoute = (target: TargetFramework) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({})
`
