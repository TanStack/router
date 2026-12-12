import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizePath } from '../src/core/utils'
import {
  createCodeSplitterTransforms,
  expectValidModules,
  importSources,
  routeFile,
  transformWithRouteHmrPlugin,
} from './regression-helpers'
import { getModuleErrors } from './validate-module'
import type { Config } from '../src/core/config'
import type { HmrStyle } from '../src/core/hmr'

const routeSource = (name: string) => `
import { createFileRoute } from '@tanstack/react-router'
const state = { name: ${JSON.stringify(name)} }
export const Route = createFileRoute('/${name}')({
  loader: () => state,
  head: () => ({ meta: [{ title: state.name }] }),
  component: () => <p>{state.name}</p>,
  errorComponent: () => <p>error in ${name}</p>,
})
`

describe('code-splitter plugin pipeline', () => {
  it('compiles a split module the same way when its id has extra query parameters', async () => {
    const file = routeFile('query')
    const code = routeSource('query')
    const splitter = await createCodeSplitterTransforms(
      {},
      { [file]: '/query' },
    )
    expect(splitter.reference(code, file)).toContain('tsr-split=component')

    const virtual = splitter.virtual(code, `${file}?tsr-split=component`)
    expect(virtual).toContain('state.name')
    expect(splitter.virtual(code, `${file}?tsr-split=component&t=123`)).toBe(
      virtual,
    )
    expect(splitter.virtual(code, `${file}?t=123&tsr-split=component`)).toBe(
      virtual,
    )
    const shared = splitter.shared(code, `${file}?tsr-shared=1`)
    expect(shared).toContain('"query"')
    expect(splitter.shared(code, `${file}?tsr-shared=1&t=123`)).toBe(shared)
  })

  it('compiles the split modules of a route with its own shared bindings after another route', async () => {
    const files = {
      shared: routeFile('shared'),
      unshared: routeFile('unshared'),
    }
    const splitter = await createCodeSplitterTransforms(
      {},
      { [files.shared]: '/shared', [files.unshared]: '/unshared' },
    )
    const code = routeSource('shared')
    // Bundlers transform the route modules first, then the chunks they import.
    splitter.reference(code, files.shared)
    splitter.reference(
      `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/unshared')({ component: () => <p /> })
`,
      files.unshared,
    )
    const component = splitter.virtual(
      code,
      `${files.shared}?tsr-split=component`,
    )!
    expect(importSources(component)).toContain(`${files.shared}?tsr-shared=1`)
    expect(splitter.shared(code, `${files.shared}?tsr-shared=1`)).toContain(
      '"shared"',
    )
  })

  // A dev server that serves the route file's output from a cache compiles a
  // split chunk or the shared module before the route file.
  const orderCases: Array<{
    name: string
    options: Partial<Config>
    chunk: string
  }> = [
    { name: 'the default groupings', options: {}, chunk: 'component' },
    {
      name: 'splitBehavior groupings',
      options: {
        codeSplittingOptions: {
          splitBehavior: () => [['loader'], ['component', 'errorComponent']],
        },
      },
      chunk: 'component---errorComponent',
    },
  ]

  it.each(orderCases)(
    'compiles the split and shared modules with $name the same way before the route file',
    async ({ options, chunk }) => {
      const file = routeFile('cached')
      const code = routeSource('cached')
      const ids = {
        reference: file,
        chunk: `${file}?tsr-split=${chunk}`,
        shared: `${file}?tsr-shared=1`,
      }
      const compile = async (order: Array<keyof typeof ids>) => {
        const splitter = await createCodeSplitterTransforms(options, {
          [file]: '/cached',
        })
        const transforms = {
          reference: splitter.reference,
          chunk: splitter.virtual,
          shared: splitter.shared,
        }
        const modules: Partial<Record<keyof typeof ids, string | null>> = {}
        for (const name of order) {
          modules[name] = transforms[name](code, ids[name])
        }
        return modules
      }

      const routeFirst = await compile(['reference', 'chunk', 'shared'])
      expect(importSources(routeFirst.chunk!)).toContain(ids.shared)
      expect(routeFirst.shared).toContain('"cached"')
      expect(await compile(['chunk', 'shared', 'reference'])).toEqual(
        routeFirst,
      )
      expect(await compile(['shared', 'chunk', 'reference'])).toEqual(
        routeFirst,
      )
    },
  )

  it('splits by the plugin-level splitBehavior for the route id', async () => {
    const file = routeFile('behavior')
    const code = routeSource('behavior')
    const splitter = await createCodeSplitterTransforms(
      {
        codeSplittingOptions: {
          splitBehavior: ({ routeId }) =>
            routeId === '/behavior'
              ? [['loader', 'component', 'errorComponent']]
              : undefined,
        },
      },
      { [file]: '/behavior' },
    )
    const reference = splitter.reference(code, file)!
    expect(reference).toContain('tsr-split=component---errorComponent---loader')
    expect(reference).not.toMatch(/tsr-split=component["']/)
    const virtual = splitter.virtual(
      code,
      `${file}?tsr-split=component---errorComponent---loader`,
    )!
    expect(virtual).toContain('error in behavior')
    expect(await getModuleErrors(virtual)).toEqual([])
  })

  it('rejects invalid splitBehavior groupings', async () => {
    const file = routeFile('invalid')
    const splitter = await createCodeSplitterTransforms(
      {
        codeSplittingOptions: {
          splitBehavior: () => [['component'], ['component']],
        },
      },
      { [file]: '/invalid' },
    )
    expect(() => splitter.reference(routeSource('invalid'), file)).toThrow(
      'The groupings returned when using `splitBehavior` for the route',
    )
  })

  it('passes the deleteNodes option to the reference compiler', async () => {
    const file = routeFile('deleted')
    const splitter = await createCodeSplitterTransforms(
      { codeSplittingOptions: { deleteNodes: ['head'] } },
      { [file]: '/deleted' },
    )
    const reference = splitter.reference(routeSource('deleted'), file)!
    expect(reference).not.toContain('head')
    expect(reference).toContain('loader')
  })

  it('reports a split module id without a split value', async () => {
    const file = routeFile('missing')
    const splitter = await createCodeSplitterTransforms(
      {},
      { [file]: '/missing' },
    )
    expect(() =>
      splitter.virtual(routeSource('missing'), `${file}?tsr-split=`),
    ).toThrow('The split value for the virtual route')
  })

  it('leaves a shared module id alone when its route has no shared bindings', async () => {
    const file = routeFile('unshared')
    const code = `
import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/unshared')({
  component: () => <p>unshared</p>,
})
`
    const splitter = await createCodeSplitterTransforms(
      {},
      { [file]: '/unshared' },
    )
    expect(splitter.reference(code, file)).toContain('tsr-split=component')
    expect(splitter.shared(code, `${file}?tsr-shared=1`)).toBeNull()
  })

  // File names from real apps: optional segments, pathless groups and escaped dots.
  it.each([
    'src/routes/{-$locale}/changelog.tsx',
    'src/routes/(marketing)/about.tsx',
    'src/routes/api/[.]well-known/security[.]txt.tsx',
  ])('imports the split modules of %s by its id', async (name) => {
    const file = normalizePath(path.join(process.cwd(), name))
    const code = routeSource('route')
    const splitter = await createCodeSplitterTransforms(
      {},
      { [file]: '/route' },
    )
    const modules = {
      reference: splitter.reference(code, file)!,
      component: splitter.virtual(code, `${file}?tsr-split=component`)!,
      shared: splitter.shared(code, `${file}?tsr-shared=1`)!,
    }
    expect(modules.reference).toContain(`${file}?tsr-split=component`)
    expect(importSources(modules.reference)).toContain(`${file}?tsr-shared=1`)
    expect(importSources(modules.component)).toContain(`${file}?tsr-shared=1`)
    await expectValidModules(modules)
  })

  it('only checks the plugin order when the router plugin is in the resolved config', async () => {
    const reactPlugin = { name: 'vite:react-babel' }
    const routerPlugin = {
      name: 'tanstack-router:code-splitter:compile-reference-file',
    }
    await expect(
      createCodeSplitterTransforms({}, {}, [reactPlugin]),
    ).resolves.toBeDefined()
    await expect(
      createCodeSplitterTransforms({}, {}, [reactPlugin, routerPlugin]),
    ).rejects.toThrow('Plugin order error')
  })
})

describe('a route module the route generator does not know', () => {
  const file = routeFile('unknown')
  const code = `
import { createFileRoute } from '@tanstack/react-router'
import { secret } from './server-only'
export const Route = createFileRoute('/unknown')({
  server: { handlers: { GET: () => new Response(secret) } },
  component: () => <p>unknown</p>,
})
`
  const options: Partial<Config> = {
    codeSplittingOptions: { deleteNodes: ['server'] },
  }
  const hostOptions: Partial<Config> = {
    codeSplittingOptions: {
      deleteNodes: ['server'],
      deleteNodesInUnknownRoutes: true,
    },
  }

  it('is left as it is', async () => {
    const splitter = await createCodeSplitterTransforms(options, {})

    expect(splitter.reference(code, file)).toBeNull()
  })

  // A plugin that embeds the code splitter can run where no generator does,
  // e.g. TanStack Start for the tests of a package without routes.
  it('loses the route options to delete, and nothing else, when the host plugin asks for it', async () => {
    const splitter = await createCodeSplitterTransforms(hostOptions, {})

    const reference = splitter.reference(code, file)!
    // (the import only the deleted option used goes with it)
    expect(reference).not.toContain('server')
    expect(importSources(reference)).toEqual(['@tanstack/react-router'])
    expect(reference).toContain('<p>unknown</p>')
    expect(reference).not.toContain('tsr-split')
    await expectValidModules({ reference })
  })

  it('is left as it is when the host plugin asks for it and there are no route options to delete', async () => {
    const splitter = await createCodeSplitterTransforms(
      { codeSplittingOptions: { deleteNodesInUnknownRoutes: true } },
      {},
    )

    expect(splitter.reference(code, file)).toBeNull()
  })

  it('does not change how a route module the generator knows is split', async () => {
    const routes = { [file]: '/unknown' }
    const hosted = await createCodeSplitterTransforms(hostOptions, routes)
    const standalone = await createCodeSplitterTransforms(options, routes)

    const reference = hosted.reference(code, file)
    expect(reference).toContain('tsr-split=component')
    expect(reference).toBe(standalone.reference(code, file))
  })
})

describe('route HMR plugin without code splitting', () => {
  function transformWith(
    options: Partial<Config> & { target: 'solid' | 'vue' },
    hmrStyle?: HmrStyle,
  ) {
    const code = `
import { createFileRoute } from '@tanstack/${options.target}-router'
export const Route = createFileRoute('/hmr')({
  component: () => <p>hmr</p>,
})
`
    return transformWithRouteHmrPlugin(
      code,
      options,
      { file: routeFile('hmr'), routeId: '/hmr' },
      hmrStyle,
    )
  }

  it.each(['solid', 'vue'] as const)(
    'appends Vite HMR handling to %s routes without changing them',
    async (target) => {
      const output = transformWith({ target })
      expect(output).toContain('import.meta.hot')
      expect(output).toContain('"/hmr"')
      expect(output).toContain('<p>hmr</p>')
      expect(output).not.toContain('TSRComponent')
      expect(await getModuleErrors(output)).toEqual([])
    },
  )

  it('uses webpack HMR with the generated route id for non-React routes', async () => {
    const output = transformWith({ target: 'solid' }, 'webpack')
    expect(output).toContain('import.meta.webpackHot')
    expect(output).not.toContain('import.meta.hot.')
    expect(output).toContain('"/hmr"')
    expect(output).not.toContain('__react_refresh_utils__')
    expect(await getModuleErrors(output)).toEqual([])
  })
})
