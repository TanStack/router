/**
 * `router.codeSplittingOptions` given to Start reaches the code splitter of
 * each Vite and Rsbuild build: what loads, and when.
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { loadedModulesExpression } from '@tanstack/compiler-test-utils/importers'
import {
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { routeFiles } from './start-build-route-app'
import type { StartBuild } from '../build-harness'

describe.each(startBundlers)('%s build', (bundler) => {
  test.each([
    {
      name: 'by default',
      router: {},
      expected: {
        loader: 'eager',
        component: 'lazy',
        loaderBringsComponent: false,
        componentBringsLoader: false,
      },
    },
    {
      name: 'with a defaultBehavior grouping the loader with the component',
      router: {
        codeSplittingOptions: {
          defaultBehavior: [['loader', 'component']] as Array<
            Array<'loader' | 'component'>
          >,
        },
      },
      expected: {
        loader: 'lazy',
        component: 'lazy',
        loaderBringsComponent: true,
        componentBringsLoader: true,
      },
    },
  ])(
    'router.codeSplittingOptions: the client build loads the route loader and component $name, and both builds run them',
    async ({ router, expected }) => {
      const { client, ssr } = await buildStart({
        bundler,
        files: routeFiles,
        entry: 'src/entry.ts',
        start: { router },
      })
      const placementScript = (load: string, other: string, key: string) =>
        `const loaded = () => [...${loadedModulesExpression}]
const atStart = loaded()
const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
await ${load}
return {
  loader: atStart.includes('loader') ? 'eager' : 'lazy',
  component: atStart.includes('component') ? 'eager' : 'lazy',
  ${key}: !atStart.includes('${other}') && loaded().includes('${other}'),
}`
      const placement = async (build: StartBuild['client']) => ({
        ...((
          await build.run(
            placementScript(
              'route.options.loader()',
              'component',
              'loaderBringsComponent',
            ),
          )
        ).result as object),
        ...((
          await build.run(
            placementScript(
              'route.options.component.preload()',
              'loader',
              'componentBringsLoader',
            ),
          )
        ).result as object),
      })
      // The SSR build need not split route options like the client (SPEC §5.3).
      expect(await placement(client)).toEqual(expected)
      const script = `const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
return {
  loader: await route.options.loader(),
  page: await entry.renderPath(entry.getRouter().routeTree, '/'),
}`
      const runs = {
        loader: 'MARK_LOADER',
        page: expect.stringContaining('MARK_COMPONENT'),
      }
      expect({
        client: (await client.run(script)).result,
        ssr: (await ssr.run(script)).result,
      }).toEqual({ client: runs, ssr: runs })
    },
  )

  test('router.codeSplittingOptions.deleteNodes: the server build erases the options, the client build erases ssr instead', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  ssr: true,
  staticData: { marker: 'MARK_STATIC' },
  component: () => 'MARK_COMPONENT',
})
`,
      },
      entry: 'src/entry.ts',
      start: {
        router: { codeSplittingOptions: { deleteNodes: ['staticData'] } },
      },
    })
    const script = `const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
return { staticData: route.options.staticData ?? null, ssr: route.options.ssr ?? null }`
    expect({
      client: (await client.run(script)).result,
      ssr: (await ssr.run(script)).result,
    }).toEqual({
      client: { staticData: { marker: 'MARK_STATIC' }, ssr: null },
      ssr: { staticData: null, ssr: true },
    })
  })

  const routeModule = (declarations: string, loader: string) =>
    `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
${declarations}export const Route = createFileRoute('/')({
  loader: ${loader},
  component: () => 'MARK_COMPONENT',
})
`
  const buildSplitLoader = (module: string) =>
    buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/routes/index.tsx': module,
        'src/client-entry.ts': `export { getRouter } from './router'\n`,
        'src/ssr-entry.ts': `export { getRouter } from './router'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      start: {
        router: {
          codeSplittingOptions: {
            defaultBehavior: [['loader'], ['component']] as Array<
              Array<'loader' | 'component'>
            >,
          },
        },
      },
    })
  const callServerFnLoader = async (
    build: Awaited<ReturnType<typeof buildSplitLoader>>,
  ) => {
    const requests = (
      await build.client.run(
        `${requestsOfPrelude}const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
const { loader } = route.options
return requestsOf((options) => (typeof loader === 'function' ? loader : loader.handler)(options))`,
      )
    ).result as Array<{ url: string }>
    expect(requests).toHaveLength(1)
    const url = requests[0]!.url.split('?')[0]!
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return callById(serverFnId(${JSON.stringify(url)}))`,
    )
    return {
      result,
      id: decodeURIComponent(url.slice(url.lastIndexOf('/') + 1)),
    }
  }
  test.each([
    { name: 'a loader calling it', loader: '(ctx) => loaderFn(ctx)' },
    { name: 'a loader', loader: 'loaderFn' },
  ])(
    'router.codeSplittingOptions: $name that is a server fn declared before the route, split into its own chunk, runs on the server',
    async ({ loader }) => {
      const built = await buildSplitLoader(
        routeModule(
          `const loaderFn = createServerFn().handler(async () => 'MARK_LOADER_FN')\n`,
          loader,
        ),
      )
      const { result, id } = await callServerFnLoader(built)
      expect(result).toBe('MARK_LOADER_FN')
      expect(built.client.where(id)).toBe('lazy')
    },
  )
  test('router.codeSplittingOptions: a loader that is a server fn written in place is split on the client, runs on the server, and nothing is reported', async () => {
    const built = await buildSplitLoader(
      routeModule('', `createServerFn().handler(async () => 'MARK_LOADER_FN')`),
    )
    const { result, id } = await callServerFnLoader(built)
    expect(result).toBe('MARK_LOADER_FN')
    expect(built.client.where(id)).toBe('lazy')
    expectNoDiagnostic(problems(built.diagnostics), {
      file: 'src/routes/index.tsx',
      root: built.root,
    })
  })
  test.each([
    {
      name: 'written in place',
      loader: `{ handler: createServerFn().handler(async () => 'MARK_LOADER_FN') }`,
    },
    {
      name: 'declared before the route',
      declarations: `const loaderFn = createServerFn().handler(async () => 'MARK_LOADER_FN')\n`,
      loader: '{ handler: loaderFn }',
    },
  ])(
    "router.codeSplittingOptions: an object-form loader's handler that is a server fn $name stays in the route module and runs on the server",
    async ({ declarations = '', loader }) => {
      const built = await buildSplitLoader(routeModule(declarations, loader))
      expect((await callServerFnLoader(built)).result).toBe('MARK_LOADER_FN')
    },
  )

  test.each([
    {
      shape: 'an array element only the loader reads',
      declarations: `const [greet, title] = [createServerFn().handler(async () => 'MARK_NESTED_FN'), 'T']`,
      loader: `() => ({ greet, title })`,
    },
    {
      shape: 'a cast array element only the loader reads',
      declarations: `const [greet, title] = [createServerFn().handler(async () => 'MARK_NESTED_FN') as any, 'T']`,
      loader: `() => ({ greet, title })`,
    },
    // the handler argument is a claim of its own, inside the server fn's
    {
      shape:
        'an array element only the loader reads, its handler an env-only function',
      declarations: `const [greet, title] = [createServerFn().handler(createServerOnlyFn(async () => 'MARK_NESTED_FN')), 'T']`,
      loader: `() => ({ greet, title })`,
    },
  ])(
    'router.codeSplittingOptions.deleteNodes: $shape inside a deleted option runs on the server',
    async ({ declarations, loader }) => {
      const { client, ssr } = await buildStart({
        bundler,
        files: {
          ...routeFiles,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
${declarations}
export const Route = createFileRoute('/')({
  loader: ${loader},
  component: () => 'MARK_COMPONENT',
})
`,
          'src/client-entry.ts': `export { getRouter } from './router'\n`,
          'src/ssr-entry.ts': `export { getRouter } from './router'
${callByIdExports}`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        start: {
          router: { codeSplittingOptions: { deleteNodes: ['loader'] } },
        },
      })
      const route = `const route = Object.values(entry.getRouter().routeTree.children).find(
  (candidate) => candidate.options.id === '/',
)
`
      const url = (
        await client.run(
          `${route}return (await route.options.loader()).greet.url`,
        )
      ).result
      expect(
        (
          await ssr.run(
            `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
          )
        ).result,
      ).toBe('MARK_NESTED_FN')
    },
  )
})
