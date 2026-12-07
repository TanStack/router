import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { tanstackReactNativeScript } from '../src/vite'
import type { TanStackReactNativeScriptViteOptions } from '../src/vite'
import type { UserConfig } from 'vite'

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
  configResolved: (config: { root: string; isProduction: boolean }) => void
  resolveId: (
    this: TestResolverContext,
    source: string,
    importer?: string,
  ) => Promise<string | ResolvedId | null>
}

const temporaryDirectories: Array<string> = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

async function createApp(files: Array<string>) {
  const root = await mkdtemp(path.join(tmpdir(), 'tanstack-ns-vite-'))
  temporaryDirectories.push(root)
  for (const file of files) {
    const absolute = path.join(root, file)
    await mkdir(path.dirname(absolute), { recursive: true })
    await writeFile(absolute, 'export {}\n')
  }
  return root
}

const resolvableExtensions = ['', '.tsx', '.ts', '.jsx', '.js']

/** Resolves relative imports against the file system, keeping queries. */
function resolveFile(source: string, importer?: string): ResolvedId | null {
  if (!importer || !source.startsWith('.')) {
    return null
  }
  const queryIndex = source.search(/[?#]/)
  const file = queryIndex >= 0 ? source.slice(0, queryIndex) : source
  const query = queryIndex >= 0 ? source.slice(queryIndex) : ''
  const base = path.resolve(path.dirname(importer), file)
  for (const extension of resolvableExtensions) {
    if (existsSync(`${base}${extension}`)) {
      return { id: `${base}${extension}${query}` }
    }
  }
  return null
}

function createFileSystemContext(): TestResolverContext {
  return {
    resolve: (source, importer) =>
      Promise.resolve(resolveFile(source, importer)),
    error(message): never {
      throw new Error(message)
    },
  }
}

function createResolver(
  root: string,
  options?: TanStackReactNativeScriptViteOptions,
): TestResolverPlugin {
  const plugin = tanstackReactNativeScript(
    options,
  ) as unknown as TestResolverPlugin
  plugin.configResolved({ root, isProduction: false })
  return plugin
}

describe('tanstackReactNativeScript', () => {
  test('disables browser module preload handling', () => {
    const plugin = tanstackReactNativeScript()
    const config = (plugin.config as () => UserConfig)()

    expect(config.build?.modulePreload).toBe(false)
  })

  test('leaves React to the NativeScript HMR dev server', () => {
    const plugin = tanstackReactNativeScript()
    const config = (
      plugin.config as (
        config: UserConfig,
        env: { command: string },
      ) => UserConfig
    )({}, { command: 'serve' })
    const aliases = (config.resolve?.alias ?? []) as unknown as Array<{
      find: RegExp
      replacement: string
    }>

    expect(
      aliases.map((alias) => [String(alias.find), alias.replacement]),
    ).toEqual([
      ['/^react-dom$/', '@tanstack/react-nativescript-router/react-dom'],
      [
        '/^use-sync-external-store\\/shim\\/with-selector$/',
        '@tanstack/react-nativescript-router/external-store',
      ],
    ])
  })
})

describe('NativeScript module resolver', () => {
  test('resolves a native sibling when the shared module does not exist', async () => {
    const root = await createApp([
      'src/router.tsx',
      'src/routeTree.gen-native.ts',
    ])
    const plugin = createResolver(root)

    await expect(
      plugin.resolveId.call(
        createFileSystemContext(),
        './routeTree.gen',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toEqual({ id: path.join(root, 'src/routeTree.gen-native.ts') })
  })

  test('leaves a missing shared module unresolved when native siblings are disabled', async () => {
    const root = await createApp([
      'src/router.tsx',
      'src/routeTree.gen-native.ts',
    ])
    const plugin = createResolver(root, { nativeOverrides: false })

    await expect(
      plugin.resolveId.call(
        createFileSystemContext(),
        './routeTree.gen',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toBeNull()
  })

  test('keeps the import query on a native sibling and the native root route', async () => {
    const root = await createApp([
      'src/app.tsx',
      'src/screens/Home.tsx',
      'src/screens/Home-native.tsx',
      'src/routes/__root.tsx',
      'src/native/root.tsx',
    ])
    const plugin = createResolver(root, {
      nativeRootRoute: 'src/native/root.tsx',
    })
    const context = createFileSystemContext()
    const importer = path.join(root, 'src/app.tsx')

    await expect(
      plugin.resolveId.call(context, './screens/Home.tsx?raw', importer),
    ).resolves.toBe(path.join(root, 'src/screens/Home-native.tsx?raw'))
    await expect(
      plugin.resolveId.call(context, './routes/__root?url', importer),
    ).resolves.toBe(path.join(root, 'src/native/root.tsx?url'))
  })

  test('resolves the web route tree to the configured native tree over a stale sibling', async () => {
    const root = await createApp([
      'src/router.tsx',
      'src/routeTree.gen.ts',
      'src/routeTree.gen-native.ts',
      'src/native/routeTree.ts',
    ])
    const plugin = createResolver(root, {
      routeTree: {
        web: 'src/routeTree.gen.ts',
        native: 'src/native/routeTree.ts',
      },
    })

    await expect(
      plugin.resolveId.call(
        createFileSystemContext(),
        './routeTree.gen',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toBe(path.join(root, 'src/native/routeTree.ts'))
  })

  test('resolves a missing web route tree to the configured native tree', async () => {
    const root = await createApp(['src/router.tsx', 'src/native/routeTree.ts'])
    const plugin = createResolver(root, {
      routeTree: {
        web: 'src/routeTree.gen.ts',
        native: 'src/native/routeTree.ts',
      },
    })

    await expect(
      plugin.resolveId.call(
        createFileSystemContext(),
        './routeTree.gen?v=1',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toBe(path.join(root, 'src/native/routeTree.ts?v=1'))
  })

  test('keeps the web route tree when it is also the native tree', async () => {
    const root = await createApp([
      'src/router.tsx',
      'src/routeTree.gen.ts',
      'src/routeTree.gen-native.ts',
    ])
    const plugin = createResolver(root, {
      routeTree: {
        web: 'src/routeTree.gen.ts',
        native: 'src/routeTree.gen.ts',
      },
    })

    await expect(
      plugin.resolveId.call(
        createFileSystemContext(),
        './routeTree.gen',
        path.join(root, 'src/router.tsx'),
      ),
    ).resolves.toBeNull()
  })
})
