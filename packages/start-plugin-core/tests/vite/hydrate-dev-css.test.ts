import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { createServer } from 'vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { startCompilerPlugin } from '../../src/vite/start-compiler-plugin/plugin'
import { HYDRATE_CSS_VIRTUAL_MODULE } from '../../src/vite/start-compiler-plugin/hydrate-dev-css'
import type { ViteDevServer } from 'vite'

const tempDirs: Array<string> = []
const servers: Array<ViteDevServer> = []

afterEach(async () => {
  while (servers.length > 0) {
    await servers.pop()!.close()
  }
  while (tempDirs.length > 0) {
    await fs.rm(tempDirs.pop()!, { recursive: true, force: true })
  }
})

async function createTempApp(files: Record<string, string>) {
  const dir = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'tss-hydrate-dev-css-')),
  )
  tempDirs.push(dir)
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(dir, relPath)
    await fs.mkdir(path.dirname(absPath), { recursive: true })
    await fs.writeFile(absPath, content, 'utf8')
  }
  return dir
}

function createStubPackagesPlugin() {
  return {
    name: 'test:stub-packages',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (
        id === '@tanstack/react-router' ||
        id === '@tanstack/react-start' ||
        id === '@tanstack/react-start/hydration' ||
        id === 'react' ||
        id === 'react/jsx-runtime' ||
        id === 'react/jsx-dev-runtime'
      ) {
        return `\0stub:${id}`
      }
      return null
    },
    load(id: string) {
      if (id === '\0stub:@tanstack/react-router') {
        return 'export const createFileRoute = () => (opts) => opts; export const lazyRouteComponent = (fn) => fn;'
      }
      if (id === '\0stub:@tanstack/react-start') {
        return 'export const Hydrate = (props) => props.children;'
      }
      if (id === '\0stub:@tanstack/react-start/hydration') {
        return 'export const never = () => ({}); export const media = () => ({}); export const visible = () => ({});'
      }
      if (id.startsWith('\0stub:react')) {
        return 'export const jsx = () => null; export const jsxs = () => null; export const jsxDEV = () => null; export const Fragment = Symbol(); export default {};'
      }
      return null
    },
  }
}

function createStartCompilerForTest() {
  return startCompilerPlugin({
    framework: 'react',
    environments: [
      { name: 'client', type: 'client' },
      { name: 'ssr', type: 'server' },
    ],
    providerEnvName: 'ssr',
  })
}

function toTransformRequestUrl(url: string, base = '/'): string {
  let normalized = url
  if (base !== '/' && normalized.startsWith(base)) {
    normalized = `/${normalized.slice(base.length)}`
  }
  if (normalized.startsWith('/@id/__x00__')) {
    return `\0${normalized.slice('/@id/__x00__'.length)}`
  }
  return normalized
}

function extractVirtualCssImportUrl(code: string): string | undefined {
  const match = code.match(
    new RegExp(`import\\s+["']([^"']*${HYDRATE_CSS_VIRTUAL_MODULE}[^"']*)["']`),
  )
  return match?.[1]
}

async function startTestServer(opts: {
  root: string
  base?: string
  withRouterSplitter?: boolean
}) {
  const plugins = [
    createStubPackagesPlugin(),
    createStartCompilerForTest(),
    ...(opts.withRouterSplitter
      ? [
          tanstackRouter({
            target: 'react',
            autoCodeSplitting: true,
            routesDirectory: path.join(opts.root, 'src/routes'),
            generatedRouteTree: path.join(opts.root, 'src/routeTree.gen.ts'),
            enableRouteGeneration: false,
          }),
        ]
      : []),
  ]
  const server = await createServer({
    root: opts.root,
    base: opts.base,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    plugins,
  })
  servers.push(server)
  return server
}

describe('hydrate-dev-css (real Vite client environment)', () => {
  test('collects cold direct, component, and nested boundary CSS while ignoring unrelated dynamic imports and side-effect-free queries', async () => {
    const root = await createTempApp({
      'src/outer.module.css': '.outer { color: red; }\n',
      'src/direct.module.css': '.direct { color: blue; }\n',
      'src/card.module.css': '.card { color: green; }\n',
      'src/card-plain.css': '.plain { border: 1px solid black; }\n',
      'src/nested.css': '.nested { color: purple; }\n',
      'src/dynamic-only.css': '.dynamic { color: orange; }\n',
      'src/inline-only.css': '.inline { color: pink; }\n',
      'src/Card.tsx': `
        import styles from './card.module.css'
        import './card-plain.css'
        import inlineCss from './inline-only.css?inline'
        export function Card() {
          const load = () => import('./dynamic-only.css')
          return <div className={styles.card} data-inline={inlineCss} onClick={load} />
        }
      `,
      'src/Page.tsx': `
        import { Hydrate } from '@tanstack/react-start'
        import { media, never } from '@tanstack/react-start/hydration'
        import outerStyles from './outer.module.css'
        import directStyles from './direct.module.css'
        import nestedCss from './nested.css'
        import { Card } from './Card'

        export function Page() {
          return (
            <div className={outerStyles.outer}>
              <Hydrate when={never()}>
                <div className={directStyles.direct} />
                <Card />
              </Hydrate>
              <Hydrate when={media('(max-width: 1px)')}>
                <Hydrate when={never()}>
                  <div data-nested={nestedCss} />
                </Hydrate>
              </Hydrate>
            </div>
          )
        }
      `,
    })

    const server = await startTestServer({ root })
    const clientEnv = server.environments.client

    const pageResult = await clientEnv.transformRequest('/src/Page.tsx')
    expect(pageResult?.code).toBeDefined()

    const virtualUrl = extractVirtualCssImportUrl(pageResult!.code)
    expect(virtualUrl).toBeDefined()

    const virtualResult = await clientEnv.transformRequest(
      toTransformRequestUrl(virtualUrl!),
    )
    expect(virtualResult?.code).toBeDefined()

    expect(virtualResult!.code).toContain('/src/direct.module.css')
    expect(virtualResult!.code).toContain('/src/card.module.css')
    expect(virtualResult!.code).toContain('/src/card-plain.css')
    expect(virtualResult!.code).toContain('/src/nested.css')
    expect(virtualResult!.code).not.toContain('/src/outer.module.css')
    expect(virtualResult!.code).not.toContain('/src/dynamic-only.css')
    expect(virtualResult!.code).not.toContain('/src/inline-only.css')
  })

  test('does not attach virtual CSS to the eager route reference after router code-splitting', async () => {
    const root = await createTempApp({
      'src/routes/__root.tsx': `
        import { createRootRoute } from '@tanstack/react-router'
        export const Route = createRootRoute({})
      `,
      'src/routes/never.module.css': '.never { color: teal; }\n',
      'src/shared/card-plain.css': '.card { color: maroon; }\n',
      'src/shared/NeverCard.tsx': `
        import './card-plain.css'
        export function NeverCard() {
          return <div className="card">Card</div>
        }
      `,
      'src/routes/css.tsx': `
        import { createFileRoute } from '@tanstack/react-router'
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import neverStyles from './never.module.css'
        import { NeverCard } from '../shared/NeverCard'

        export const Route = createFileRoute('/css')({
          component: CssPage,
        })

        function CssPage() {
          return (
            <Hydrate when={never()}>
              <div className={neverStyles.never}>Never</div>
              <NeverCard />
            </Hydrate>
          )
        }
      `,
    })

    const server = await startTestServer({ root, withRouterSplitter: true })
    const clientEnv = server.environments.client

    const routeRefResult = await clientEnv.transformRequest(
      '/src/routes/css.tsx',
    )
    expect(routeRefResult?.code).toBeDefined()
    expect(extractVirtualCssImportUrl(routeRefResult!.code)).toBeUndefined()
    expect(routeRefResult!.code).not.toContain('never.module.css')
    expect(routeRefResult!.code).not.toContain('card-plain.css')

    const splitComponentResult = await clientEnv.transformRequest(
      '/src/routes/css.tsx?tsr-split=component',
    )
    expect(splitComponentResult?.code).toBeDefined()
    const virtualUrl = extractVirtualCssImportUrl(splitComponentResult!.code)
    expect(virtualUrl).toBeDefined()

    const virtualResult = await clientEnv.transformRequest(
      toTransformRequestUrl(virtualUrl!),
    )
    expect(virtualResult?.code).toContain('/src/routes/never.module.css')
    expect(virtualResult?.code).toContain('/src/shared/card-plain.css')
  })

  test('handles Unicode and apostrophe filenames without regex extraction bugs', async () => {
    const root = await createTempApp({
      'src/café.css': '.cafe { color: brown; }\n',
      'src/用户.css': '.user { color: navy; }\n',
      "src/user's.css": '.apostrophe { color: olive; }\n',
      'src/café.tsx': `
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import './café.css'
        export function CafePage() {
          return <Hydrate when={never()}><div className="cafe" /></Hydrate>
        }
      `,
      'src/用户.tsx': `
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import './用户.css'
        export function UserPage() {
          return <Hydrate when={never()}><div className="user" /></Hydrate>
        }
      `,
      "src/user's.tsx": `
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import "./user's.css"
        export function ApostrophePage() {
          return <Hydrate when={never()}><div className="apostrophe" /></Hydrate>
        }
      `,
    })

    const server = await startTestServer({ root })
    const clientEnv = server.environments.client

    for (const [entryUrl, expectedCss] of [
      ['/src/café.tsx', 'caf'],
      ['/src/用户.tsx', '%E7%94%A8%E6%88%B7.css'],
      ["/src/user's.tsx", "user's.css"],
    ] as const) {
      const pageResult = await clientEnv.transformRequest(entryUrl)
      const virtualUrl = extractVirtualCssImportUrl(pageResult!.code)
      expect(virtualUrl, `expected virtual CSS for ${entryUrl}`).toBeDefined()

      const virtualResult = await clientEnv.transformRequest(
        toTransformRequestUrl(virtualUrl!),
      )
      expect(virtualResult?.code).toBeDefined()
      expect(virtualResult!.code).not.toBe('export {}\n')
      expect(
        decodeURI(virtualResult!.code).includes(decodeURI(expectedCss)),
      ).toBe(true)
    }
  })

  test('cleans up ownership when the last Hydrate boundary is removed and updates when child CSS imports change', async () => {
    const root = await createTempApp({
      'src/a.css': '.a { color: red; }\n',
      'src/b.css': '.b { color: blue; }\n',
      'src/Child.tsx': `
        import './a.css'
        export function Child() { return <div className="a" /> }
      `,
      'src/Page.tsx': `
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import { Child } from './Child'
        export function Page() {
          return <Hydrate when={never()}><Child /></Hydrate>
        }
      `,
    })

    const server = await startTestServer({ root })
    const clientEnv = server.environments.client

    const initialPage = await clientEnv.transformRequest('/src/Page.tsx')
    const rawVirtualUrl = extractVirtualCssImportUrl(initialPage!.code)
    expect(rawVirtualUrl).toBeDefined()
    const virtualUrl = toTransformRequestUrl(rawVirtualUrl!)

    const initialVirtual = await clientEnv.transformRequest(virtualUrl)
    expect(initialVirtual!.code).toContain('/src/a.css')
    expect(initialVirtual!.code).not.toContain('/src/b.css')

    // Edit Child.tsx to swap ./a.css -> ./b.css and run hotUpdate hooks
    const childFile = path.join(root, 'src/Child.tsx')
    await fs.writeFile(
      childFile,
      `import './b.css'\nexport function Child() { return <div className="b" /> }\n`,
      'utf8',
    )
    const childMod = clientEnv.moduleGraph.getModuleById(childFile)!
    expect(childMod).toBeDefined()
    clientEnv.moduleGraph.invalidateModule(childMod)
    const virtualMod = await clientEnv.moduleGraph.getModuleByUrl(virtualUrl)
    expect(virtualMod).toBeDefined()

    const hotUpdatePlugins = clientEnv.plugins.filter(
      (p) => p.name === 'tanstack-start-core:hydrate-dev-css-virtual',
    )
    expect(hotUpdatePlugins).toHaveLength(1)
    const updatedMods = await (
      hotUpdatePlugins[0]!.hotUpdate as (
        this: { environment: typeof clientEnv },
        ctx: {
          file: string
          modules: Array<typeof childMod>
          timestamp: number
        },
      ) => Promise<Array<typeof childMod> | undefined>
    ).call(
      { environment: clientEnv },
      { file: childFile, modules: [childMod], timestamp: Date.now() },
    )
    expect(updatedMods?.some((m) => m.id === virtualMod!.id)).toBe(true)

    const refreshedVirtual = await clientEnv.transformRequest(virtualUrl)
    expect(refreshedVirtual!.code).toContain('/src/b.css')
    expect(refreshedVirtual!.code).not.toContain('/src/a.css')

    // Remove the last Hydrate boundary from Page.tsx
    const pageFile = path.join(root, 'src/Page.tsx')
    await fs.writeFile(
      pageFile,
      `export function Page() { return <div>plain</div> }\n`,
      'utf8',
    )
    const pageMod = clientEnv.moduleGraph.getModuleById(pageFile)!
    clientEnv.moduleGraph.invalidateModule(pageMod)

    const updatedAfterRemoval =
      await clientEnv.transformRequest('/src/Page.tsx')
    expect(
      extractVirtualCssImportUrl(updatedAfterRemoval!.code),
    ).toBeUndefined()

    // A subsequent edit to Page.tsx must not return the removed virtual module
    const secondEditResult = await (
      hotUpdatePlugins[0]!.hotUpdate as (
        this: { environment: typeof clientEnv },
        ctx: {
          file: string
          modules: Array<typeof pageMod>
          timestamp: number
        },
      ) => Promise<Array<typeof pageMod> | undefined>
    ).call(
      { environment: clientEnv },
      { file: pageFile, modules: [pageMod], timestamp: Date.now() },
    )
    expect(secondEditResult).toBeUndefined()
  })

  test('works with a custom Vite basepath', async () => {
    const root = await createTempApp({
      'src/never.css': '.never { color: cyan; }\n',
      'src/Page.tsx': `
        import { Hydrate } from '@tanstack/react-start'
        import { never } from '@tanstack/react-start/hydration'
        import './never.css'
        export function Page() {
          return <Hydrate when={never()}><div className="never" /></Hydrate>
        }
      `,
    })

    const server = await startTestServer({ root, base: '/custom-app/' })
    const clientEnv = server.environments.client

    const pageResult = await clientEnv.transformRequest('/src/Page.tsx')
    const virtualUrl = extractVirtualCssImportUrl(pageResult!.code)!
    expect(virtualUrl).toBeDefined()

    const normalizedVirtualUrl = toTransformRequestUrl(
      virtualUrl,
      '/custom-app/',
    )
    const virtualResult = await clientEnv.transformRequest(normalizedVirtualUrl)
    expect(virtualResult?.code).toContain('/custom-app/src/never.css')
    expect(virtualResult?.code).not.toContain('/custom-app/custom-app/')
  })
})
