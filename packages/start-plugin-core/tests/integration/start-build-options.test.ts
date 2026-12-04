/**
 * Documented Start plugin options that reach the compilers (server fn ids, the
 * route tree) take effect in real builds.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { rootRouteFile, routerFile } from '../request-probe'
import { solidAppConfig } from './hydrate-pages'

const greetFiles = {
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_HANDLER')
`,
  'src/client-entry.ts': `export { greet } from './fns'\n`,
  'src/ssr-entry.ts': `export { greet } from './fns'
${callByIdExports}`,
}

function typeCheck(root: string, files: Array<string>) {
  const program = ts.createProgram(
    files.map((file) => path.join(root, file)),
    {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      jsx: ts.JsxEmit.Preserve,
      skipLibCheck: true,
      types: [],
    },
  )
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => {
    const where = diagnostic.file
      ? `${path.relative(root, diagnostic.file.fileName)}:${diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1}`
      : ''
    return `${where} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`
  })
}

/**
 * The generated route tree is `@ts-nocheck`: a broken import there would only
 * make these types `any`.
 */
const registerChecks = (
  withConfig: boolean,
  framework: 'react' | 'solid',
) => `import type { Register } from '@tanstack/${framework}-start'
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
type Expect<T extends true> = T
export type Checks = [
  Expect<Equal<Register['ssr'], true>>,
  Expect<Equal<Register['router']['brand'], 'ROUTER'>>,
  ${withConfig ? `Expect<Equal<Register['config'], { brand: 'CONFIG' }>>,` : `Expect<Equal<'config' extends keyof Register ? true : false, false>>,`}
]
// @ts-expect-error the registered router is the app's
export const router: Register['router'] = { brand: 'OTHER' }
${
  withConfig
    ? `// @ts-expect-error the registered config is the app's
export const config: Register['config'] = { brand: 'OTHER' }`
    : ''
}
`

describe.each(startBundlers)('%s build', (bundler) => {
  test.each([undefined, ''])(
    'serverFns.generateFunctionId returning %j: the default id, which the SSR build resolves',
    async (returned) => {
      const { client, ssr } = await buildStart({
        bundler,
        files: greetFiles,
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        start: { serverFns: { generateFunctionId: () => returned } },
      })
      const url = (await client.run(`return entry.greet.url`)).result
      expect(
        (
          await ssr.run(
            `${callByIdPrelude}const id = serverFnId(${JSON.stringify(url)})
return { id, value: await callById(id) }`,
          )
        ).result,
      ).toEqual({
        id: expect.stringMatching(/^[0-9a-f]{64}$/),
        value: 'MARK_HANDLER',
      })
    },
  )

  test('serverFns.generateFunctionId returning an id: the client calls that id, which the SSR build resolves', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: greetFiles,
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      start: { serverFns: { generateFunctionId: () => 'my-custom-id' } },
    })
    const url = (await client.run(`return entry.greet.url`)).result
    expect(
      (
        await ssr.run(
          `${callByIdPrelude}return {
  id: serverFnId(${JSON.stringify(url)}),
  value: await callById('my-custom-id'),
}`,
        )
      ).result,
    ).toEqual({ id: 'my-custom-id', value: 'MARK_HANDLER' })
  })

  test('serverFns.generateFunctionId embedding functionName: each server fn of one module reaches its own handler', async () => {
    const received = new Set<string>()
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const first = { twice: createServerFn().handler(async () => 'the first twice') }
export const second = { twice: createServerFn().handler(async () => 'the second twice') }
export const outer = {
  fn: createServerFn().handler(async () => 'in outer'),
  inner: { fn: createServerFn().handler(async () => 'in inner') },
}
`,
        'src/client-entry.ts': `export * from './fns'\n`,
        'src/ssr-entry.ts': `export * from './fns'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      start: {
        serverFns: {
          generateFunctionId: ({ filename, functionName }) => {
            received.add(functionName)
            return `${filename.replace(/[^A-Za-z0-9]+/g, '-')}-${functionName}`
          },
        },
      },
    })
    const urls = (
      await client.run(`return {
  first: entry.first.twice.url,
  second: entry.second.twice.url,
  outer: entry.outer.fn.url,
  inner: entry.outer.inner.fn.url,
}`)
    ).result as Record<string, string>
    expect(
      (
        await ssr.run(
          `${callByIdPrelude}const urls = ${JSON.stringify(urls)}
const called = {}
for (const [name, url] of Object.entries(urls)) {
  called[name] = await callById(serverFnId(url))
}
return called`,
        )
      ).result,
    ).toEqual({
      first: 'the first twice',
      second: 'the second twice',
      outer: 'in outer',
      inner: 'in inner',
    })
    expect([...received].sort()).toEqual([
      'fn_createServerFn_handler',
      'fn_createServerFn_handler_1',
      'twice_createServerFn_handler',
      'twice_createServerFn_handler_1',
    ])
  })

  test.each([
    { name: 'with', withStart: true, framework: 'react' },
    { name: 'without', withStart: false, framework: 'react' },
    { name: 'with', withStart: true, framework: 'solid' },
  ] as const)(
    'the route tree registers the router and Start config ($framework, $name src/start.ts) for TypeScript, and keeps the router.routeTreeFileFooter',
    async ({ withStart, framework }) => {
      const { ssr } = await buildStart({
        bundler,
        framework,
        ...(framework === 'solid' && solidAppConfig),
        files: {
          'src/routes/__root.tsx': rootRouteFile(
            `@tanstack/${framework}-router`,
          ),
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/${framework}-router'
export const Route = createFileRoute('/')({ component: () => null })
`,
          'src/router.ts': `import { createRouter } from '@tanstack/${framework}-router'
import { routeTree } from './routeTree.gen'
export const getRouter = async () =>
  Object.assign(createRouter({ routeTree }), { brand: 'ROUTER' as const })
`,
          ...(withStart && {
            'src/start.ts': `export const startInstance = { getOptions: async () => ({ brand: 'CONFIG' as const }) }
`,
          }),
          'src/entry.ts': `export { FOOTER } from './routeTree.gen'\n`,
        },
        entry: { client: 'src/router.ts', ssr: 'src/entry.ts' },
        start: {
          router: {
            routeTreeFileFooter: [`export const FOOTER = 'MARK_USER_FOOTER'`],
          },
        },
      })
      expect((await ssr.run(`return entry.FOOTER`)).result).toBe(
        'MARK_USER_FOOTER',
      )
      await writeFile(
        path.join(ssr.root, 'src/check.ts'),
        registerChecks(withStart, framework),
      )
      expect(
        typeCheck(ssr.root, ['src/routeTree.gen.ts', 'src/check.ts']),
      ).toEqual([])
    },
  )

  test('the client route tree keeps the router.routeTreeFileHeader and routeTreeFileFooter lines', async () => {
    const files = {
      'src/routes/__root.tsx': rootRouteFile('@tanstack/react-router'),
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => null })
`,
      'src/entry.ts': `export { HEADER, FOOTER } from './routeTree.gen'\n`,
    }
    const { client, ssr } = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: {
        router: {
          routeTreeFileHeader: [`export const HEADER = 'MARK_USER_HEADER'`],
          routeTreeFileFooter: [`export const FOOTER = 'MARK_USER_FOOTER'`],
        },
      },
    })
    for (const side of [client, ssr]) {
      expect(
        (await side.run(`return [entry.HEADER, entry.FOOTER]`)).result,
      ).toEqual(['MARK_USER_HEADER', 'MARK_USER_FOOTER'])
    }
  })

  test('server.build.staticNodeEnv: false leaves process.env.NODE_ENV to the server at runtime', async () => {
    const { ssr } = await buildStart({
      bundler,
      files: {
        'src/client-entry.ts': `export {}\n`,
        'src/ssr-entry.ts': `export const env = () => process.env.NODE_ENV\n`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      start: { server: { build: { staticNodeEnv: false } } },
    })
    expect(ssr.where('process.env.NODE_ENV')).not.toBe('nowhere')
  })

  // #8437: a route tree the project's formatter would rewrite.
  test.each([
    {
      from: 'the router options',
      files: {} as Record<string, string>,
      start: { router: { quoteStyle: 'double', semicolons: true } } as const,
    },
    {
      from: 'tsr.config.json',
      files: {
        'tsr.config.json': JSON.stringify({
          quoteStyle: 'double',
          semicolons: true,
        }),
      },
      start: {},
    },
  ])(
    'the route tree, Start footer included, follows quoteStyle and semicolons of $from',
    async ({ files, start }) => {
      const { ssr } = await buildStart({
        bundler,
        files: {
          ...files,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => null })
`,
          'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = async () => createRouter({ routeTree })
`,
          'src/start.ts': `export const startInstance = { getOptions: async () => ({}) }
`,
        },
        entry: 'src/router.ts',
        start,
      })
      const code = await readFile(
        path.join(ssr.root, 'src/routeTree.gen.ts'),
        'utf8',
      )
      const source = ts.createSourceFile(
        'routeTree.gen.ts',
        code,
        ts.ScriptTarget.Latest,
        true,
      )
      const quotes = new Set<string>()
      const statements: Array<string> = []
      const visit = (node: ts.Node) => {
        if (ts.isStringLiteral(node) && !/["']/.test(node.text)) {
          quotes.add(node.getText(source)[0]!)
        }
        if (
          ts.isImportDeclaration(node) ||
          ts.isVariableStatement(node) ||
          ts.isPropertySignature(node)
        ) {
          statements.push(node.getText(source))
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
      expect([...quotes]).toEqual(['"'])
      expect(statements.length).toBeGreaterThan(0)
      expect(statements.filter((text) => !text.endsWith(';'))).toEqual([])
    },
  )

  test('routesDirectory and generatedRouteTree of tsr.config.json: the app builds its route tree from there', async () => {
    const { ssr } = await buildStart({
      bundler,
      files: {
        'tsr.config.json': JSON.stringify({
          routesDirectory: './src/pages',
          generatedRouteTree: './src/routes.gen.ts',
        }),
        'src/pages/__root.tsx': rootRouteFile('@tanstack/react-router'),
        'src/pages/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: () => 'MARK_ABOUT' })
`,
        'src/router.ts': routerFile('@tanstack/react-router').replace(
          './routeTree.gen',
          './routes.gen',
        ),
      },
      entry: 'src/router.ts',
    })
    expect(
      await readFile(path.join(ssr.root, 'src/routes.gen.ts'), 'utf8'),
    ).toContain("from './pages/about'")
  })

  test('router.disableTypes: the app builds with its JavaScript route tree', async () => {
    const { ssr } = await buildStart({
      bundler,
      files: {
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => 'MARK_INDEX' })
`,
        'src/entry.ts': routerFile('@tanstack/react-router'),
      },
      entry: 'src/entry.ts',
      start: { router: { disableTypes: true } },
    })
    expect(
      (await ssr.run(`return Object.keys(entry.getRouter().routesById)`))
        .result,
    ).toContain('/')
  })

  // #7768
  test('generator plugins of router.plugins see the route tree', async () => {
    const seen = new Set<string>()
    const { ssr } = await buildStart({
      bundler,
      files: {
        'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: () => 'MARK_ABOUT' })
`,
        'src/entry.ts': routerFile('@tanstack/react-router'),
      },
      entry: 'src/entry.ts',
      start: {
        router: {
          plugins: [
            {
              name: 'probe',
              onRouteTreeChanged: ({ model }) => {
                for (const route of model.routes) {
                  seen.add(route.id)
                }
              },
            },
          ],
        },
      },
    })
    const routeIds = (
      await ssr.run(`return Object.keys(entry.getRouter().routesById)`)
    ).result as Array<string>
    expect(routeIds).toContain('/about')
    expect([...seen].sort()).toEqual(
      routeIds.filter((id) => id !== '__root__').sort(),
    )
  })
})
