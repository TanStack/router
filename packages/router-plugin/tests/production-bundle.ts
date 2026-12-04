/**
 * Production client bundles carry nothing of the dev server's additions
 * (route HMR, React Refresh support; SPEC G7). The production build (the
 * bundler's mode, `NODE_ENV` unset, default `addHmr`) must equal a control
 * with route HMR off, chunk for chunk, render the route, and hold none of the
 * dev runtime's markers.
 */
import { expect } from 'vitest'
import {
  build,
  buildWithRsbuild,
  clientMountEntry,
  routeApp,
  routeHead,
} from './build-harness'
import type {
  BuildResult,
  Bundler,
} from '@tanstack/compiler-test-utils/build-harness'
import type { Framework } from './build-harness'

const route = (
  framework: Framework,
) => `${routeHead(framework)}function Page() {
  return <p>MARK_PAGE</p>
}
function Failure() {
  return <p>MARK_FAILURE</p>
}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  errorComponent: Failure,
  component: Page,
})
`

/** `routeFile` as the index route, or as the root the entry re-exports. */
function appOf(routeFile: string, framework: Framework) {
  if (!/\bcreateRootRoute(?:WithContext)?\b/.test(routeFile)) {
    return routeApp(routeFile, { env: 'client', framework })
  }
  return routeApp(
    `${routeHead(framework)}export const Route = createFileRoute('/')({})\n`,
    {
      env: 'client',
      framework,
      files: {
        'routes/__root.tsx': routeFile,
        'entry.ts': clientMountEntry.replace(
          "'./routes/index'",
          "'./routes/__root'",
        ),
      },
    },
  )
}

/**
 * As an app builds it, or the control (route HMR off). `modeLeftOut`
 * (webpack, Rspack): no `mode` in the app's build (the control's has one).
 */
async function productionBuild(
  bundler: Bundler | 'rsbuild',
  framework: Framework,
  autoCodeSplitting: boolean,
  control: boolean,
  routeFile = route(framework),
  modeLeftOut = false,
) {
  const pluginOptions = {
    autoCodeSplitting,
    codeSplittingOptions: { addHmr: control ? false : undefined },
  }
  const nodeEnv = control ? 'production' : null
  const files = appOf(routeFile, framework)
  return bundler === 'rsbuild'
    ? buildWithRsbuild({ nodeEnv, pluginOptions, files })
    : build({
        bundler,
        framework,
        env: 'client',
        nodeEnv,
        pluginOptions,
        files,
        ...(modeLeftOut && {
          configure: (options: Record<string, unknown>) => {
            delete options.mode
          },
        }),
      })
}

function output(result: BuildResult) {
  return Object.fromEntries(
    result.chunks.map((chunk) => [chunk.fileName, chunk.code]),
  )
}

/** See the module comment; the module's own route renders `MARK_PAGE`. */
export async function expectProductionClientBundle(
  bundler: Bundler | 'rsbuild',
  framework: Framework,
  autoCodeSplitting: boolean,
  routeFile?: string,
  modeLeftOut = false,
) {
  const app = await productionBuild(
    bundler,
    framework,
    autoCodeSplitting,
    false,
    routeFile,
    modeLeftOut,
  )
  const control = await productionBuild(
    bundler,
    framework,
    autoCodeSplitting,
    true,
    routeFile,
    modeLeftOut,
  )
  const run = await app.run(
    'const { component } = entry.Route.options\nif (component) await entry.mount(component)',
  )
  if (routeFile === undefined) {
    expect(run.html).toContain('MARK_PAGE')
    expect(app.where('MARK_PAGE')).toBe(autoCodeSplitting ? 'lazy' : 'eager')
  }
  expect(output(app)).toEqual(output(control))
  for (const [file, code] of Object.entries(output(app))) {
    expect(code, file).not.toMatch(
      /__tsrHot|__tsrRouteHmr|__TSR_ROUTERS__|vite:afterUpdate|MissingFactoryError|addStatusHandler/,
    )
  }
}

/**
 * Routes whose route HMR compile differs, run in dev by
 * integration/route-hmr-dev-addhmr-off.test.ts.
 */
const fileRoute = (
  options: string,
  declarations = '',
  framework: Framework = 'react',
) => `import { createFileRoute } from '@tanstack/${framework}-router'
${declarations}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  ${options}
})`

const posts = `function PostsComponent() {
  return <div>posts</div>
}
function PostsErrorComponent() {
  return <div>Error loading posts</div>
}`

export const routeShapes: Array<{
  name: string
  route: string
  targetFramework?: Framework
}> = [
  {
    name: 'a split route',
    route: fileRoute('component: PostsComponent,', posts),
  },
  {
    name: 'a route with two split components',
    route: fileRoute(
      'component: PostsComponent,\n  errorComponent: PostsErrorComponent,',
      posts,
    ),
  },
  {
    name: 'a route with lowercase components',
    route: `${routeHead()}export const Route = createFileRoute('/')({
  pendingComponent: pendingComponent,
  errorComponent: errorComponent,
  component: component,
})
function pendingComponent() {
  return <div>Pending</div>
}
function errorComponent() {
  return <div>Error</div>
}
function component() {
  return <div>Hello</div>
}`,
  },
  {
    name: 'a root route',
    route: `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  shellComponent: ({ children }) => <html>{children}</html>,
  component: () => <div>root</div>,
})`,
  },
  {
    name: 'a root route with context',
    route: `import { createRootRouteWithContext } from '@tanstack/react-router'
interface MyRouterContext {
  auth: boolean
}
export const Route = createRootRouteWithContext<MyRouterContext>()({
  component: RootComponent,
})
function RootComponent() {
  return <div>Hello</div>
}`,
  },
  {
    name: 'an explicitly undefined component',
    route: `${routeHead()}export const Route = createFileRoute('/')({ component: undefined })`,
  },
  {
    name: 'a Solid route',
    route: fileRoute('component: PostsComponent,', posts, 'solid'),
    targetFramework: 'solid',
  },
]
