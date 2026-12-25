import { describe, expect, test, vi } from 'vitest'
import { addSafeModule } from '../../src/vite/safe-module'
import { devServerPlugin } from '../../src/vite/dev-server-plugin/plugin'
import type { EnvironmentModuleNode, Plugin } from 'vite'

describe('addSafeModule', () => {
  test('normalizes filesystem paths while preserving query strings', () => {
    const added: Array<string> = []
    const env = {
      addSafeModule(id: string) {
        added.push(id)
      },
    }

    addSafeModule(env, 'C:\\app\\src\\..\\src\\routes\\index.tsx')
    addSafeModule(env, 'C:\\app\\src\\App.vue?vue&type=style&index=0&lang.css')

    expect(added).toEqual([
      'C:/app/src/routes/index.tsx',
      'C:/app/src/App.vue?vue&type=style&index=0&lang.css',
    ])
  })

  test('ignores virtual IDs, nullish IDs, and Vite < 8.4 environments without addSafeModule', () => {
    const addSafeModuleSpy = vi.fn()
    const env = { addSafeModule: addSafeModuleSpy }

    addSafeModule(env, '\0virtual:start')
    addSafeModule(env, '')
    addSafeModule(env, null)
    addSafeModule(env, undefined)
    addSafeModule({}, '/app/src/routes/index.tsx')
    addSafeModule(undefined, '/app/src/routes/index.tsx')

    expect(addSafeModuleSpy).not.toHaveBeenCalled()
  })
})

describe('devServerPlugin allow-list support', () => {
  test('registers the server entry and route CSS modules during dev', async () => {
    const serverSafeModules = new Set<string>()
    const clientSafeModules = new Set<string>()
    const addSafe = (set: Set<string>, id: string) => {
      set.add(id)
      set.add(id.split('?')[0]!)
    }
    const assertAllowed = (set: Set<string>, id: string) => {
      const clean = id.split('?')[0]!
      if (!set.has(id) || !set.has(clean)) {
        throw Object.assign(new Error(`Denied ID ${id}`), {
          code: 'ERR_DENIED_ID',
          id,
        })
      }
    }

    const cssNode = {
      id: '/app/src/styles/home.css',
      url: '/src/styles/home.css',
      file: '/app/src/styles/home.css',
      importedModules: new Set(),
      transformResult: null,
    } as unknown as EnvironmentModuleNode

    const routeNode = {
      id: '/app/src/routes/index.tsx',
      url: '/src/routes/index.tsx',
      file: '/app/src/routes/index.tsx',
      importedModules: new Set(),
      transformResult: {
        code: '',
        map: null,
        deps: ['/src/styles/home.css'],
      },
    } as unknown as EnvironmentModuleNode

    const serverModules = new Map<string, EnvironmentModuleNode>()
    const middlewares: Array<
      (req: any, res: any, next: () => void) => Promise<void> | void
    > = []

    const viteDevServer = {
      config: {
        root: '/app',
        experimental: {},
        server: { middlewareMode: true },
      },
      middlewares: {
        use(
          fn: (req: any, res: any, next: () => void) => Promise<void> | void,
        ) {
          middlewares.push(fn)
        },
      },
      environments: {
        ssr: {
          addSafeModule(id: string) {
            addSafe(serverSafeModules, id)
          },
          moduleGraph: {
            async getModuleByUrl(url: string) {
              return serverModules.get(url)
            },
          },
          async transformRequest(url: string) {
            if (url === '/src/routes/index.tsx') {
              assertAllowed(serverSafeModules, '/app/src/routes/index.tsx')
              serverModules.set(routeNode.url, routeNode)
              serverModules.set(cssNode.url, cssNode)
              return routeNode.transformResult
            }
            return null
          },
        },
        client: {
          addSafeModule(id: string) {
            addSafe(clientSafeModules, id)
          },
          moduleGraph: {
            async getModuleByUrl() {
              return undefined
            },
          },
          async transformRequest(url: string) {
            if (url === '/src/styles/home.css') {
              assertAllowed(clientSafeModules, '/app/src/styles/home.css')
              return {
                code: `const __vite__css = ${JSON.stringify('.home-marker { color: rebeccapurple; }')}`,
                map: null,
              }
            }
            return null
          },
        },
      },
    }

    const plugins = devServerPlugin({
      getConfig: (() => ({})) as any,
      getServerEntry: () =>
        '/app/node_modules/@tanstack/react-start/dist/plugin/default-entry/server.ts',
      devSsrStylesEnabled: true,
      installDevServerMiddleware: false,
    }) as Array<Plugin>

    const plugin = plugins[0]!
    const configureServer = plugin.configureServer as unknown as (
      server: typeof viteDevServer,
    ) => unknown
    configureServer(viteDevServer)

    expect(
      serverSafeModules.has(
        '/app/node_modules/@tanstack/react-start/dist/plugin/default-entry/server.ts',
      ),
    ).toBe(true)

    const previousManifest = (globalThis as any).TSS_ROUTES_MANIFEST
    ;(globalThis as any).TSS_ROUTES_MANIFEST = {
      '/': { filePath: '/app/src/routes/index.tsx' },
    }
    try {
      const headers = new Map<string, string>()
      let body = ''
      await middlewares[0]!(
        { url: '/@tanstack-start/styles.css?routes=%2F' },
        {
          setHeader(name: string, value: string) {
            headers.set(name, value)
          },
          end(content: string) {
            body = content
          },
        },
        () => {},
      )

      expect(headers.get('Content-Type')).toBe('text/css')
      expect(body).toContain('/* /src/styles/home.css */')
      expect(body).toContain('.home-marker { color: rebeccapurple; }')
    } finally {
      ;(globalThis as any).TSS_ROUTES_MANIFEST = previousManifest
    }
  })
})
