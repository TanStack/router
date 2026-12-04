/**
 * Route options imported from another module (SPEC J2.8, J2.14): the route
 * works and the compiler splits them (removes `deleteNodes` with what only
 * they import) or tells the developer once naming the file, or refuses the
 * route. A local options object is the control.
 */
import { describe, expect, it } from 'vitest'
import {
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { expectNoProblems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectValidModules, head, loadRoute } from './route-app'
import type { DeletableNodes } from '../src'
import type { RouteAppOptions } from './route-app'

const localOptions = `${head}import { readSecret } from './admin-helper'
const options = {
  component: () => 'MARK_X_PAGE',
  loader: () => 'MARK_X_DATA',
  server: { handlers: { GET: () => readSecret() } },
}
export const Route = createFileRoute('/x')(options)
`

/** Start's client list of `deleteNodes`. */
const deleteNodes: Array<DeletableNodes> = ['ssr', 'server', 'headers']

/** Loads the local-options route, its modules checked. */
async function loadLocal(options: RouteAppOptions = {}) {
  const route = await loadRoute(localOptions, {
    files: {
      'admin-helper.ts': `export const readSecret = () => 'MARK_HELPER_SECRET'\n`,
    },
    routeId: '/x',
    ...options,
  })
  await expectValidModules(route)
  return route
}

describe('route options held in a local object', () => {
  it('splits the component and keeps the route working, with nothing reported', async () => {
    const route = await loadLocal()
    expect(await route.isLazy('component')).toBe(true)
    const [html, loaded] = await route.run<[string, unknown]>(
      `return [await renderRoute(), await options.loader()]`,
    )
    expect(html).toContain('MARK_X_PAGE')
    expect(loaded).toBe('MARK_X_DATA')
    expectNoProblems(await route.diagnostics())
  })

  it('removes the options of deleteNodes, and what only they import', async () => {
    const route = await loadLocal({ deleteNodes })
    expect(await route.requested()).not.toContain('/admin-helper.ts')
    const [server, html] = await route.run<[boolean, string]>(
      `return ['server' in options, await renderRoute()]`,
    )
    expect(server).toBe(false)
    expect(html).toContain('MARK_X_PAGE')
  })
})

describe('a route factory called without options', () => {
  // every Start app's `createRootRoute()`
  it('compiles with deleteNodes, nothing reported', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute('/x')()\n`,
      { routeId: '/x', deleteNodes },
    )
    await expectValidModules(route)
    expectNoProblems(await route.diagnostics())
  })
})

describe('route options with a spread or a computed key that holds none of deleteNodes', () => {
  // Source: start-plugin-core's server-only-routes builds (a page whose
  // component the options spread in, `[key]: Page`).
  it.each([
    {
      name: 'a spread of a local object',
      declaration: `const page = { component: () => 'MARK_X_PAGE' }`,
      option: '...page',
    },
    {
      name: 'a computed key naming a const',
      declaration: `const key = 'component'`,
      option: `[key]: () => 'MARK_X_PAGE'`,
    },
  ])(
    'removes the options of deleteNodes next to $name, nothing reported',
    async ({ declaration, option }) => {
      const route = await loadRoute(
        `${head}import { readSecret } from './admin-helper'
${declaration}
export const Route = createFileRoute('/x')({
  server: { handlers: { GET: () => readSecret() } },
  ${option},
})
`,
        {
          files: {
            'admin-helper.ts': `export const readSecret = () => 'MARK_HELPER_SECRET'\n`,
          },
          routeId: '/x',
          deleteNodes,
        },
      )
      await expectValidModules(route)
      expect(await route.requested()).not.toContain('/admin-helper.ts')
      const [server, html] = await route.run<[boolean, string]>(
        `return ['server' in options, await renderRoute()]`,
      )
      expect(server).toBe(false)
      expect(html).toContain('MARK_X_PAGE')
      expectNoProblems(await route.diagnostics())
    },
  )
})

describe('route options imported from another module', () => {
  const importedOptions = `${head}import { options } from './-x.options'
export const Route = createFileRoute('/x')(options)
`
  const files = {
    'routes/-x.options.tsx': `import { readSecret } from '../admin-helper'
export const options = {
  component: () => 'MARK_X_PAGE',
  loader: () => 'MARK_X_DATA',
  server: { handlers: { GET: () => readSecret() } },
}
`,
    'admin-helper.ts': `export const readSecret = () => 'MARK_HELPER_SECRET'\n`,
  }

  /** What the page saw of the route (or the error), and the diagnostics. */
  async function serve(nodes?: Array<DeletableNodes>) {
    const route = await loadRoute(importedOptions, {
      filename: 'routes/x.tsx',
      routeId: '/x',
      hmr: true,
      deleteNodes: nodes,
      files,
      // its own dev server: an unsplit route is reported once per server
      fresh: true,
    })
    const file = route.host.file('routes/x.tsx')
    let error: unknown
    let seen:
      | { html: string; loaded: unknown; split: boolean; server: boolean }
      | undefined
    try {
      await route.transform()
      seen = await route.run(`return {
  html: await renderRoute(),
  loaded: await options.loader(),
  split: 'preload' in options.component,
  server: 'server' in options,
}`)
    } catch (caught) {
      error = caught
    }
    return {
      route,
      file,
      error,
      seen,
      diagnostics: [...diagnosticsOf(error), ...(await route.diagnostics())],
    }
  }

  /** Whether the route works; otherwise an error names the route file. */
  function expectWorkingOrRefused(served: Awaited<ReturnType<typeof serve>>) {
    const { route, seen, error, file, diagnostics } = served
    if (error !== undefined || !seen) {
      expectDiagnostic(diagnostics, {
        severity: 'error',
        file,
        root: route.host.root,
      })
      return false
    }
    expect(seen.html).toContain('MARK_X_PAGE')
    expect(seen.loaded).toBe('MARK_X_DATA')
    return true
  }

  it('keep the route working through the real router, or are refused naming the route file', async () => {
    expectWorkingOrRefused(await serve())
  })

  // main: the route is left unsplit, silently.
  it('are split, or reported once naming the route file', async () => {
    const served = await serve()
    if (!expectWorkingOrRefused(served)) {
      return
    }
    if (!served.seen!.split) {
      expectDiagnostic(served.diagnostics, {
        severity: 'warning',
        file: served.file,
        root: served.route.host.root,
        times: 1,
      })
    }
  })

  // main: the `server` option ships to the client, silently (J4.12).
  it('lose the options of deleteNodes and what only they import, or are reported once naming the route file', async () => {
    const served = await serve(deleteNodes)
    if (!expectWorkingOrRefused(served)) {
      return
    }
    const kept =
      served.seen!.server ||
      (await served.route.requested()).includes('/admin-helper.ts')
    if (kept) {
      expectDiagnostic(served.diagnostics, {
        severity: 'warning',
        file: served.file,
        root: served.route.host.root,
        times: 1,
      })
    }
  })
})

// A warning naming one option of deleteNodes says it in the singular
describe('a warning naming one option of deleteNodes', () => {
  it.each([
    {
      name: 'options imported from another module',
      code: `${head}import { options } from './-x.options'
export const Route = createFileRoute('/x')(options)
`,
      says: '`ssr` in them is not removed',
    },
    {
      name: 'a spread of imported options',
      code: `${head}import { options } from './-x.options'
export const Route = createFileRoute('/x')({ ...options })
`,
      says: 'If the spread holds `ssr`, it stays in client code',
    },
    {
      name: 'a route constructor called without its options call',
      code: `${head}export const Route = createFileRoute('/x')
`,
      says: '`ssr` in its options is not removed',
    },
  ])('$name', async ({ code, says }) => {
    const route = await loadRoute(code, {
      filename: 'routes/x.tsx',
      routeId: '/x',
      deleteNodes: ['ssr'],
      files: {
        'routes/-x.options.tsx': `export const options = { ssr: false, component: () => 'MARK_X_PAGE' }\n`,
      },
      fresh: true,
    })
    try {
      await route.transform()
    } catch {
      // (the route fails in the page: only the report is read)
    }
    const warning = expectDiagnostic(await route.diagnostics(), {
      severity: 'warning',
      file: route.host.file('routes/x.tsx'),
      root: route.host.root,
    })
    expect(warning.text).toContain(says)
  })
})

describe('a component option naming an import', () => {
  // Nothing is written onto the foreign module's export (SPEC J2.1, J3).
  it('renders a frozen component imported from another module, nothing reported', async () => {
    const route = await loadRoute(
      `${head}import { page } from './page-component'
export const Route = createFileRoute('/x')({
  component: page,
  loader: () => 'MARK_X_DATA',
})
`,
      {
        files: {
          'page-component.tsx': `export const page = Object.freeze(() => <p>MARK_X_PAGE</p>)\n`,
        },
        routeId: '/x',
        // route HMR on: the development markers of the route's components
        hmr: true,
      },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(true)
    expect(await route.run('return renderRoute()')).toContain('MARK_X_PAGE')
    expectNoProblems(await route.diagnostics())
  })
})
