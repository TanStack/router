import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  getNativeGeneratedRouteTree,
  tanstackStartNativeScript,
} from '../src/plugin/nativescript'
import {
  configureNativeScriptStart,
  createNativeScriptServerFnFetch,
} from '../src/nativescript'
import type { AnyStartInstanceOptions } from '@tanstack/start-client-core'

type ResolvedId = { id: string; external?: boolean }

interface TestResolverContext {
  resolve: (
    source: string,
    importer?: string,
    options?: { skipSelf?: boolean },
  ) => Promise<ResolvedId | null>
  error: (message: string) => never
}

interface TestResolverPlugin {
  configResolved: (config: { root: string }) => void
  resolveId: (
    this: TestResolverContext,
    source: string,
    importer?: string,
  ) => Promise<string | ResolvedId | null>
}

const temporaryDirectories: Array<string> = []

afterEach(async () => {
  delete (window as Window & { __TSS_START_OPTIONS__?: unknown })
    .__TSS_START_OPTIONS__
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

async function createFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'tanstack-nativescript-'))
  temporaryDirectories.push(root)

  const files = {
    importer: path.join(root, 'src/app.tsx'),
    screen: path.join(root, 'src/screens/Home.tsx'),
    nativeScreen: path.join(root, 'src/screens/Home-native.tsx'),
    rootRoute: path.join(root, 'src/routes/__root.tsx'),
    nativeRootRoute: path.join(root, 'src/native/root-route.tsx'),
  }

  await Promise.all([
    mkdir(path.dirname(files.screen), { recursive: true }),
    mkdir(path.dirname(files.rootRoute), { recursive: true }),
    mkdir(path.dirname(files.nativeRootRoute), { recursive: true }),
  ])
  await Promise.all(
    Object.values(files).map((file) => writeFile(file, 'export {}\n')),
  )

  return { root, files }
}

interface TestConfiguredPlugin {
  name: string
  configResolved?: (config: { root: string }) => void | Promise<void>
}

function getResolverPlugin(
  options: Parameters<typeof tanstackStartNativeScript>[0],
): TestResolverPlugin {
  return configureNativeScriptPlugins({ ...options, router: false })
}

function getPlugins(
  options: Parameters<typeof tanstackStartNativeScript>[0],
): Array<TestConfiguredPlugin> {
  return tanstackStartNativeScript(options).filter(
    Boolean,
  ) as unknown as Array<TestConfiguredPlugin>
}

function configureNativeScriptPlugins(
  options: Parameters<typeof tanstackStartNativeScript>[0],
): TestResolverPlugin {
  const resolver = getPlugins(options).find(
    (plugin) => plugin.name === 'tanstack-react-start:nativescript-resolver',
  )
  return resolver as unknown as TestResolverPlugin
}

/** Runs configResolved for the route tree, resolver, and generator plugins. */
async function configureNativeBuild(
  root: string,
  options: Parameters<typeof tanstackStartNativeScript>[0],
  { generate = true } = {},
): Promise<TestResolverPlugin> {
  const plugins = getPlugins(options)
  for (const plugin of plugins) {
    if (
      plugin.name === 'tanstack-react-start:nativescript-route-tree' ||
      plugin.name === 'tanstack-react-start:nativescript-resolver' ||
      (generate && plugin.name === 'tanstack:router-generator')
    ) {
      await plugin.configResolved?.({ root })
    }
  }
  return plugins.find(
    (plugin) => plugin.name === 'tanstack-react-start:nativescript-resolver',
  ) as unknown as TestResolverPlugin
}

async function writeFiles(root: string, files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    const absolute = path.join(root, file)
    await mkdir(path.dirname(absolute), { recursive: true })
    await writeFile(absolute, content)
  }
}

const routeFiles = {
  '__root.tsx': `import { createRootRoute } from '@tanstack/react-router'\n\nexport const Route = createRootRoute()\n`,
  'index.tsx': `import { createFileRoute } from '@tanstack/react-router'\n\nexport const Route = createFileRoute('/')({})\n`,
}

function createResolverContext(
  resolve: TestResolverContext['resolve'],
): TestResolverContext {
  return {
    resolve,
    error(message): never {
      throw new Error(message)
    },
  }
}

describe('NativeScript Start resolver', () => {
  test('resolves native screens, the native root route, and app package aliases', async () => {
    const { root, files } = await createFixture()
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
      nativeRootRoute: 'src/native/root-route.tsx',
    })
    plugin.configResolved({ root })

    const resolve = vi.fn<TestResolverContext['resolve']>(async (source) => {
      if (source === './screens/Home') {
        return { id: files.screen }
      }
      if (source === './routes/__root') {
        return { id: files.rootRoute }
      }
      if (source === '@tanstack/react-nativescript-router') {
        return { id: '/resolved/react-nativescript-router.js' }
      }
      if (source === '@tanstack/react-start/nativescript') {
        return { id: '/resolved/react-start-nativescript.js' }
      }
      return null
    })
    const context = createResolverContext(resolve)

    await expect(
      plugin.resolveId.call(context, './screens/Home', files.importer),
    ).resolves.toBe(files.nativeScreen)
    await expect(
      plugin.resolveId.call(context, './routes/__root', files.importer),
    ).resolves.toBe(files.nativeRootRoute)
    await expect(
      plugin.resolveId.call(context, '@tanstack/react-router', files.importer),
    ).resolves.toEqual({ id: '/resolved/react-nativescript-router.js' })
    await expect(
      plugin.resolveId.call(context, '@tanstack/react-start', files.importer),
    ).resolves.toEqual({ id: '/resolved/react-start-nativescript.js' })
  })

  test('does not redirect imports from dependencies', async () => {
    const { root } = await createFixture()
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
    })
    plugin.configResolved({ root })
    const resolve = vi.fn<TestResolverContext['resolve']>(async () => null)

    await expect(
      plugin.resolveId.call(
        createResolverContext(resolve),
        '@tanstack/react-router',
        path.join(root, 'node_modules/example/index.js'),
      ),
    ).resolves.toBeNull()
    expect(resolve).not.toHaveBeenCalled()
  })

  test('keeps the native root override when native siblings are disabled', async () => {
    const { root, files } = await createFixture()
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
      nativeOverrides: false,
      nativeRootRoute: 'src/native/root-route.tsx',
    })
    plugin.configResolved({ root })
    const resolve = vi.fn<TestResolverContext['resolve']>(async (source) => {
      if (source === './routes/__root') {
        return { id: files.rootRoute }
      }
      if (source === './screens/Home') {
        return { id: files.screen }
      }
      return null
    })
    const context = createResolverContext(resolve)

    await expect(
      plugin.resolveId.call(context, './routes/__root', files.importer),
    ).resolves.toBe(files.nativeRootRoute)
    await expect(
      plugin.resolveId.call(context, './screens/Home', files.importer),
    ).resolves.toBeNull()
  })

  test('replaces the root route in the routes directory set by tsr.config.json', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'tanstack-nativescript-'))
    temporaryDirectories.push(root)
    const importer = path.join(root, 'app/routeTree.gen.ts')
    const rootRoute = path.join(root, 'app/pages/__root.tsx')
    const nativeRootRoute = path.join(root, 'app/native/root-route.tsx')
    await Promise.all([
      mkdir(path.dirname(rootRoute), { recursive: true }),
      mkdir(path.dirname(nativeRootRoute), { recursive: true }),
    ])
    await Promise.all([
      ...[importer, rootRoute, nativeRootRoute].map((file) =>
        writeFile(file, 'export {}\n'),
      ),
      writeFile(
        path.join(root, 'tsr.config.json'),
        JSON.stringify({ routesDirectory: './app/pages' }),
      ),
    ])
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
      appDirectories: ['app'],
      nativeRootRoute: 'app/native/root-route.tsx',
    })
    plugin.configResolved({ root })
    const context = createResolverContext(async (source) =>
      source === './pages/__root' ? { id: rootRoute } : null,
    )

    await expect(
      plugin.resolveId.call(context, './pages/__root', importer),
    ).resolves.toBe(nativeRootRoute)
  })

  test('resolves the web route tree import to the native generated tree', async () => {
    const { root } = await createFixture()
    const router = path.join(root, 'src/router.tsx')
    const webRouteTree = path.join(root, 'src/routeTree.gen.ts')
    const nativeRouteTree = path.join(
      root,
      getNativeGeneratedRouteTree('./src/routeTree.gen.ts'),
    )
    await Promise.all(
      [router, webRouteTree, nativeRouteTree].map((file) =>
        writeFile(file, 'export {}\n'),
      ),
    )
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
    })
    plugin.configResolved({ root })
    const context = createResolverContext(async (source) =>
      source === './routeTree.gen' ? { id: webRouteTree } : null,
    )

    expect(nativeRouteTree).toBe(path.join(root, 'src/routeTree.gen-native.ts'))
    await expect(
      plugin.resolveId.call(context, './routeTree.gen', router),
    ).resolves.toBe(nativeRouteTree)
  })

  test('generates and resolves the native route tree next to the tsr.config.json web tree', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'tanstack-nativescript-'))
    temporaryDirectories.push(root)
    await writeFiles(root, {
      'tsr.config.json': JSON.stringify({
        routesDirectory: './app/routes',
        generatedRouteTree: './app/routeTree.gen.ts',
      }),
      'app/router.tsx': 'export {}\n',
      'app/routes/__root.tsx': routeFiles['__root.tsx'],
      'app/routes/index.tsx': routeFiles['index.tsx'],
    })
    const nativeRouteTree = path.join(root, 'app/routeTree.gen-native.ts')

    const plugin = await configureNativeBuild(root, {
      serverFnBase: 'https://api.example.com/_serverFn/',
      appDirectories: ['app'],
    })

    expect(existsSync(nativeRouteTree)).toBe(true)
    expect(existsSync(path.join(root, 'app/routeTree.gen.ts'))).toBe(false)
    await expect(
      plugin.resolveId.call(
        createResolverContext(async () => null),
        './routeTree.gen',
        path.join(root, 'app/router.tsx'),
      ),
    ).resolves.toBe(nativeRouteTree)
  })

  test('keeps an explicitly configured web route tree over a stale native sibling', async () => {
    const { root } = await createFixture()
    const webRouteTree = path.join(root, 'src/routeTree.gen.ts')
    await writeFiles(root, {
      'src/router.tsx': 'export {}\n',
      'src/routeTree.gen.ts': 'export {}\n',
      'src/routeTree.gen-native.ts': 'export {}\n',
    })
    const plugin = await configureNativeBuild(
      root,
      {
        serverFnBase: 'https://api.example.com/_serverFn/',
        router: { generatedRouteTree: './src/routeTree.gen.ts' },
      },
      { generate: false },
    )

    await expect(
      plugin.resolveId.call(
        createResolverContext(async (source) =>
          source === './routeTree.gen' ? { id: webRouteTree } : null,
        ),
        './routeTree.gen',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toBeNull()
  })

  test('fails configuration when the native root route is missing', async () => {
    const { root } = await createFixture()
    const plugin = getResolverPlugin({
      serverFnBase: 'https://api.example.com/_serverFn/',
      nativeRootRoute: 'src/native/missing.tsx',
    })

    expect(() => plugin.configResolved({ root })).toThrow(
      'NativeScript root route does not exist',
    )
  })
})

describe('NativeScript Start runtime', () => {
  test('adds the request origin without replacing caller headers', async () => {
    const fetchImplementation = vi.fn<typeof fetch>(async () => new Response())
    const nativeFetch = createNativeScriptServerFnFetch(fetchImplementation)

    await nativeFetch('https://api.example.com/_serverFn/test', {
      headers: { Authorization: 'Bearer test' },
    })

    const init = fetchImplementation.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('Origin')).toBe('https://api.example.com')
    expect(headers.get('Authorization')).toBe('Bearer test')
  })

  test('installs the native server-function fetch by default', () => {
    configureNativeScriptStart()

    const options = (
      window as Window & {
        __TSS_START_OPTIONS__?: AnyStartInstanceOptions
      }
    ).__TSS_START_OPTIONS__

    expect(options?.serverFns?.fetch).toBeTypeOf('function')
  })

  test('merges client fetch configuration across initialization', async () => {
    const firstFetch = vi.fn<typeof fetch>(async () => new Response())
    const secondFetch = vi.fn<typeof fetch>(async () => new Response())

    configureNativeScriptStart({ serverFns: { fetch: firstFetch } })
    configureNativeScriptStart({ serverFns: { fetch: secondFetch } })

    await getConfiguredServerFnFetch()('https://api.example.com/_serverFn/a')

    expect(firstFetch).not.toHaveBeenCalled()
    expect(secondFetch).toHaveBeenCalledTimes(1)
  })

  test('adds the request origin to a custom transport', async () => {
    const customFetch = vi.fn<typeof fetch>(async () => new Response())
    configureNativeScriptStart({ serverFns: { fetch: customFetch } })

    await getConfiguredServerFnFetch()('https://api.example.com/_serverFn/a')

    const headers = new Headers(customFetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Origin')).toBe('https://api.example.com')
  })

  test('keeps an Origin supplied to a custom transport', async () => {
    const customFetch = vi.fn<typeof fetch>(async () => new Response())
    configureNativeScriptStart({ serverFns: { fetch: customFetch } })

    await getConfiguredServerFnFetch()('https://api.example.com/_serverFn/a', {
      headers: { Origin: 'https://app.example.com' },
    })

    const headers = new Headers(customFetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Origin')).toBe('https://app.example.com')
  })

  test('does not stack origin wrappers across initialization', () => {
    const customFetch = vi.fn<typeof fetch>(async () => new Response())
    configureNativeScriptStart({ serverFns: { fetch: customFetch } })
    const configured = getConfiguredServerFnFetch()

    configureNativeScriptStart()
    expect(getConfiguredServerFnFetch()).toBe(configured)

    const wrapped = createNativeScriptServerFnFetch(customFetch)
    configureNativeScriptStart({ serverFns: { fetch: wrapped } })
    expect(getConfiguredServerFnFetch()).toBe(wrapped)
  })
})

function getConfiguredServerFnFetch(): typeof fetch {
  const options = (
    window as Window & {
      __TSS_START_OPTIONS__?: AnyStartInstanceOptions
    }
  ).__TSS_START_OPTIONS__
  const configured = options?.serverFns?.fetch
  if (!configured) {
    throw new Error('serverFns.fetch is not configured')
  }
  return configured
}
