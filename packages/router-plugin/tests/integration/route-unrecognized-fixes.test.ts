/**
 * A listed route file whose `Route` the code splitter does not read (J2.10):
 * a misused router route constructor is reported naming the file, and the
 * offered fix makes it a route the splitter reads (R101). A route made by the
 * app's own helper is reported nothing.
 */
import { describe, expect, it } from 'vitest'
import { expectNoProblems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticPosition,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { build } from '../build-harness'
import { expectValidModules, loadRoute } from '../route-app'

const RP = '@tanstack/react-router'

const rootFile = `import { Outlet, createRootRoute } from '${RP}'
export const Route = createRootRoute({ component: () => <Outlet /> })
`
const page = `{ component: () => <p>MARK_PAGE</p> }`
const fixedIndex = {
  'routes/index.tsx': `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/')(${page})
`,
}

/** A client build of an app of file routes (`routes/`) whose entry is its route tree. */
async function buildApp(files: Record<string, string>) {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    minify: false,
    files: {
      'routes/__root.tsx': rootFile,
      'entry.ts': `export { routeTree } from './routeTree.gen'\n`,
      ...files,
    },
  })
  return { app, diagnostics: [...app.warnings, ...app.consoleMessages] }
}

interface Row {
  name: string
  /** The route file reported. */
  file: string
  /** The app as written. */
  files: Record<string, string>
  /** The app with the fix the report offers. */
  fixed: Record<string, string>
  /** The fixed route's component is split (not for a root or a lazy file). */
  split: boolean
  /** The text the report points at, when the row checks the printed position. */
  at?: string
  /** A route that works as written and the build does nothing to: nothing is reported. */
  quiet?: true
}

const rows: Array<Row> = [
  {
    name: 'a route constructor called without its options call',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/')
`,
    },
    fixed: fixedIndex,
    split: true,
    at: "Route = createFileRoute('/')\n",
  },
  {
    name: 'the context root constructor without its context call',
    file: 'routes/__root.tsx',
    files: {
      'routes/__root.tsx': `import { Outlet, createRootRouteWithContext } from '${RP}'
export const Route = createRootRouteWithContext({ component: () => <Outlet /> })
`,
    },
    fixed: {
      'routes/__root.tsx': `import { Outlet, createRootRouteWithContext } from '${RP}'
interface Ctx { user?: string }
export const Route = createRootRouteWithContext<Ctx>()({ component: () => <Outlet /> })
`,
    },
    split: false,
  },
  {
    name: 'the root constructor called twice',
    file: 'routes/__root.tsx',
    files: {
      'routes/__root.tsx': `import { Outlet, createRootRoute } from '${RP}'
export const Route = createRootRoute()({ component: () => <Outlet /> })
`,
    },
    fixed: { 'routes/__root.tsx': rootFile },
    split: false,
  },
  {
    name: 'the root constructor called twice in a file route',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createRootRoute } from '${RP}'
export const Route = createRootRoute()(${page})
`,
    },
    fixed: fixedIndex,
    split: true,
  },
  {
    name: 'a wrapped route call',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
const wrap = <T,>(route: T) => route
export const Route = wrap(createFileRoute('/')(${page}))
`,
    },
    fixed: fixedIndex,
    split: true,
  },
  {
    name: 'a wrapped route call in a lazy route file',
    file: 'routes/index.lazy.tsx',
    files: {
      'routes/index.lazy.tsx': `import { createLazyFileRoute } from '${RP}'
const wrap = <T,>(route: T) => route
export const Route = wrap(createLazyFileRoute('/')(${page}))
`,
    },
    fixed: {
      'routes/index.lazy.tsx': `import { createLazyFileRoute } from '${RP}'
export const Route = createLazyFileRoute('/')(${page})
`,
    },
    split: false,
    quiet: true,
  },
  {
    name: 'a wrapped root route call',
    file: 'routes/__root.tsx',
    files: {
      'routes/__root.tsx': `import { Outlet, createRootRoute } from '${RP}'
const wrap = <T,>(route: T) => route
export const Route = wrap(createRootRoute({ component: () => <Outlet /> }))
`,
    },
    fixed: { 'routes/__root.tsx': rootFile },
    split: false,
    quiet: true,
  },
  {
    name: 'route options in a `let` that is reassigned',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
let options = ${page}
options = { ...options }
export const Route = createFileRoute('/')(options)
`,
    },
    fixed: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
const options = ${page}
export const Route = createFileRoute('/')(options)
`,
    },
    split: true,
  },
  {
    name: 'a code-based `createRoute`',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createRoute } from '${RP}'
import { Route as rootRoute } from './__root'
export const Route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <p>MARK_PAGE</p>,
})
`,
    },
    fixed: fixedIndex,
    split: true,
    at: 'Route = createRoute({',
  },
  {
    name: 'a code-based `createRoute` through a namespace in the root route file',
    file: 'routes/__root.tsx',
    files: {
      'routes/__root.tsx': `import * as R from '${RP}'
export const Route = R.createRoute({ component: () => <R.Outlet /> } as any)
`,
    },
    fixed: { 'routes/__root.tsx': rootFile },
    split: false,
  },
  {
    name: 'a `Route` destructured from an object',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
export const { Route } = { Route: createFileRoute('/')(${page}) }
`,
    },
    fixed: fixedIndex,
    split: true,
    at: '{ Route } = {',
  },
  {
    name: 'a `Route` destructured from an array a const holds',
    file: 'routes/index.tsx',
    files: {
      'routes/index.tsx': `import { createFileRoute } from '${RP}'
const routes = [createFileRoute('/')(${page})]
export const [Route] = routes
`,
    },
    fixed: fixedIndex,
    split: true,
  },
]

describe('a listed route the code splitter does not read', () => {
  it.for(rows)(
    '$name is reported (unless quiet), and the offered fix is read',
    async ({ file, files, fixed, split, at, quiet }) => {
      const before = await buildApp(files)
      if (quiet) {
        expectNoProblems(before.diagnostics)
        return
      }
      expectDiagnostic(before.diagnostics, {
        severity: 'warning',
        file,
        root: before.app.root,
      })
      if (at !== undefined) {
        // (a Vite build prints the position in the message only)
        const { line, column } = diagnosticPosition(files[file]!, at)
        expect(before.diagnostics.map((d) => d.text).join('\n')).toContain(
          `${file}:${line}:${column}`,
        )
      }

      const after = await buildApp(fixed)
      expectNoProblems(after.diagnostics)
      if (split) {
        expect(after.app.where('MARK_PAGE')).toBe('lazy')
      }
    },
  )
})

// (a dev server: the production build fails on the undeclared name)
it('a route constructor imported as a type only is reported, and the offered fix is read', async () => {
  const before = await loadRoute(
    `import type { createFileRoute } from '${RP}'
export const Route = createFileRoute('/x')(${page})
`,
    { routeId: '/x', fresh: true },
  )
  await before.transform()
  expectDiagnostic(await before.diagnostics(), {
    severity: 'warning',
    file: 'route.tsx',
    root: before.host.root,
  })

  const after = await loadRoute(
    `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/x')(${page})
`,
    { routeId: '/x', fresh: true },
  )
  await expectValidModules(after)
  expect(await after.isLazy('component')).toBe(true)
  expectNoProblems(await after.diagnostics())
})

const helper = {
  'lib/app-route.ts': `import { createFileRoute } from '${RP}'
export const createAppRoute = (id: any) => (options: any) => createFileRoute(id)(options)
`,
}

describe("a route made by the app's own helper", () => {
  it.for([
    {
      name: 'in a file using the router package through a namespace import',
      route: `import * as R from '${RP}'
import { createAppRoute } from '../lib/app-route'
export const Route = createAppRoute('/')({
  component: () => <R.Link to="/">MARK_PAGE</R.Link>,
})
`,
    },
    {
      name: 'in a file importing a route constructor for something else',
      route: `import { createFileRoute } from '${RP}'
import { createAppRoute } from '../lib/app-route'
export const makeRoute = createFileRoute
export const Route = createAppRoute('/')(${page})
`,
    },
  ])('$name is reported nothing', async ({ route }) => {
    const { diagnostics } = await buildApp({
      ...helper,
      'routes/index.tsx': route,
    })
    expectNoProblems(diagnostics)
  })
})
