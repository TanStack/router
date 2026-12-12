import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createBuilder, createServer, normalizePath } from 'vite'
import { describe, expect, test, vi } from 'vitest'
import { importProtectionPlugin } from '../../src/vite/import-protection-plugin/plugin'
import { parseStartConfig } from '../../src/vite/schema'
import type { Plugin } from 'vite'
import type { ImportProtectionOptions } from '../../src/schema'
import type { GetConfigFn } from '../../src/types'

function createGetConfig(
  root: string,
  srcDirectory: string,
  importProtection?: ImportProtectionOptions,
): GetConfigFn {
  const startConfig = parseStartConfig(
    {
      srcDirectory: path.relative(root, srcDirectory) || '.',
      importProtection,
    },
    { framework: 'react' },
    root,
  )

  return () => ({
    startConfig,
    resolvedStartConfig: {
      root,
      startFilePath: undefined,
      routerFilePath: '',
      srcDirectory,
      basePaths: {
        publicBase: '/',
        assetBase: { dev: '/', build: '/' },
      },
      outputDirectories: {
        client: 'dist/client',
        server: 'dist/server',
      },
    },
  })
}

function createPluginsAndSpy(
  root: string,
  srcDirectory: string,
  importProtection?: ImportProtectionOptions,
) {
  const pluginOption = importProtectionPlugin({
    getConfig: createGetConfig(root, srcDirectory, importProtection),
    framework: 'react',
    environments: [
      { name: 'client', type: 'client' },
      { name: 'ssr', type: 'server' },
    ],
    providerEnvName: 'ssr',
  })

  if (!Array.isArray(pluginOption)) {
    throw new Error('Expected importProtectionPlugin to return a plugin array')
  }

  const plugins = pluginOption as Array<Plugin>
  const transformCachePlugin = plugins.find(
    (plugin) =>
      plugin.name === 'tanstack-start-core:import-protection-transform-cache',
  )

  if (
    !transformCachePlugin?.transform ||
    typeof transformCachePlugin.transform !== 'object'
  ) {
    throw new Error(
      'Expected transform-cache plugin to expose an object transform hook',
    )
  }

  const transformSpy = vi.spyOn(transformCachePlugin.transform, 'handler')

  return { plugins, transformSpy }
}

async function writeFiles(root: string, files: Record<string, string>) {
  await Promise.all(
    Object.entries(files).map(async ([relPath, code]) => {
      const fullPath = path.join(root, relPath)
      await mkdir(path.dirname(fullPath), { recursive: true })
      await writeFile(fullPath, code)
    }),
  )
}

describe('tanstack-start-core:import-protection-transform-cache transform.filter', () => {
  test('skips node_modules and virtual modules during build while still transforming src files', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-default-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/fake-lib/package.json': JSON.stringify({
          name: 'fake-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/fake-lib/index.js': 'export const value = 42\n',
        'src/helper.ts': 'export const helper = (n: number) => n + 1\n',
        'src/entry.ts':
          "import { value } from 'fake-lib'\nimport { helper } from './helper'\nconsole.log(helper(value))\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(root, srcDirectory)
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await builder.buildApp()

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(normalizePath(entry))
      expect(transformedIds).toContain(
        normalizePath(path.join(srcDirectory, 'helper.ts')),
      )
      expect(transformedIds.some((id) => id.includes('/node_modules/'))).toBe(
        false,
      )
      expect(
        transformedIds.some(
          (id) => id.startsWith('\0') || id.startsWith('virtual:'),
        ),
      ).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('still transforms node_modules files when importProtection.include targets them', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-include-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/internal-pkg/package.json': JSON.stringify({
          name: 'internal-pkg',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/internal-pkg/index.js': 'export const internalVal = 7\n',
        'src/entry.ts':
          "import { internalVal } from 'internal-pkg'\nconsole.log(internalVal)\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(
        root,
        srcDirectory,
        {
          include: ['src/**', '**/node_modules/internal-pkg/**'],
        },
      )
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await builder.buildApp()

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(
        normalizePath(path.join(root, 'node_modules/internal-pkg/index.js')),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('skips node_modules when custom include is paired with explicit node_modules exclusion', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-include-exclude-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/fake-lib/package.json': JSON.stringify({
          name: 'fake-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/fake-lib/index.js': 'export const value = 1\n',
        'packages/shared/util.ts': 'export const util = (n: number) => n * 2\n',
        'src/entry.ts':
          "import { value } from 'fake-lib'\nimport { util } from '../packages/shared/util'\nconsole.log(util(value))\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(
        root,
        srcDirectory,
        {
          include: ['src/**', 'packages/**'],
          exclude: ['**/node_modules/**'],
        },
      )
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await builder.buildApp()

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(normalizePath(entry))
      expect(transformedIds).toContain(
        normalizePath(path.join(root, 'packages/shared/util.ts')),
      )
      expect(transformedIds.some((id) => id.includes('/node_modules/'))).toBe(
        false,
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('does not exclude src files when srcDirectory itself resides under a node_modules path', async () => {
    const outerTmp = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-nested-')),
    )
    const root = path.join(outerTmp, 'node_modules', 'nested-app')
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'src/entry.ts': 'export const nested = true\nconsole.log(nested)\n',
      })

      const { plugins, transformSpy } = createPluginsAndSpy(root, srcDirectory)
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await builder.buildApp()

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(normalizePath(entry))
    } finally {
      await rm(outerTmp, { recursive: true, force: true })
    }
  }, 20_000)

  test('skips node_modules in dev server while still transforming src files', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-dev-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/fake-lib/package.json': JSON.stringify({
          name: 'fake-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/fake-lib/index.js': 'export const value = 99\n',
        'src/entry.ts':
          "import { value } from 'fake-lib'\nexport const out = value\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(root, srcDirectory)
      const entry = path.join(srcDirectory, 'entry.ts')
      const depFile = path.join(root, 'node_modules/fake-lib/index.js')

      const server = await createServer({
        root,
        configFile: false,
        logLevel: 'silent',
        server: { middlewareMode: true, ws: false },
        optimizeDeps: { noDiscovery: true },
        plugins,
      })

      try {
        await server.environments.ssr.transformRequest(entry)
        await server.environments.ssr.transformRequest(depFile)
      } finally {
        await server.close()
      }

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(normalizePath(entry))
      expect(transformedIds.some((id) => id.includes('/node_modules/'))).toBe(
        false,
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('does not exclude src files when root resides under node_modules even with explicit exclude', async () => {
    const outerTmp = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-nested-exclude-')),
    )
    const root = path.join(outerTmp, 'node_modules', 'nested-app')
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'src/entry.ts': 'export const nested = true\nconsole.log(nested)\n',
      })

      const { plugins, transformSpy } = createPluginsAndSpy(
        root,
        srcDirectory,
        {
          include: ['src/**'],
          exclude: ['**/node_modules/**'],
        },
      )
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await builder.buildApp()

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )

      expect(transformedIds).toContain(normalizePath(entry))
    } finally {
      await rm(outerTmp, { recursive: true, force: true })
    }
  }, 20_000)

  test('still reports .server file violations in client builds when node_modules are filtered out', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-violation-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/fake-lib/package.json': JSON.stringify({
          name: 'fake-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/fake-lib/index.js': 'export const value = 10\n',
        'src/secret.server.ts': 'export const secret = "top-secret"\n',
        'src/entry.ts':
          "import { value } from 'fake-lib'\nimport { secret } from './secret.server'\nconsole.log(value, secret)\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(root, srcDirectory)
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      await expect(builder.buildApp()).rejects.toThrow(/secret\.server/)

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )
      expect(transformedIds.some((id) => id.includes('/node_modules/'))).toBe(
        false,
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('preserves self-denial for denied files under srcDirectory/node_modules when excludeFiles allows them', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-src-nm-')),
    )
    const srcDirectory = path.join(root, 'src')

    try {
      await writeFiles(root, {
        'node_modules/fake-lib/package.json': JSON.stringify({
          name: 'fake-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/fake-lib/index.js': 'export const value = 10\n',
        'src/node_modules/local-secret.server.ts':
          'export const secret = "src-nm-secret"\n',
        'src/entry.ts':
          "import { value } from 'fake-lib'\nimport { secret } from './node_modules/local-secret.server'\nconsole.log(value, secret)\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(
        root,
        srcDirectory,
        {
          behavior: 'mock',
          client: { excludeFiles: [] },
        },
      )
      const entry = path.join(srcDirectory, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      const clientOutput = await builder.build(builder.environments.client!)
      const clientChunks = Array.isArray(clientOutput)
        ? clientOutput.flatMap((out) => out.output)
        : 'output' in clientOutput
          ? clientOutput.output
          : []
      const clientCode = clientChunks
        .filter((item) => item.type === 'chunk')
        .map((chunk) => chunk.code)
        .join('\n')

      // Self-denial replaced the denied file with a mock, so its original
      // secret literal must not leak into the client bundle.
      expect(clientCode).not.toContain('src-nm-secret')

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )
      expect(transformedIds).toContain(
        normalizePath(
          path.join(srcDirectory, 'node_modules/local-secret.server.ts'),
        ),
      )
      expect(transformedIds).not.toContain(
        normalizePath(path.join(root, 'node_modules/fake-lib/index.js')),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)

  test('preserves self-denial when srcDirectory equals root and excludeFiles allows node_modules', async () => {
    const root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'start-ip-filter-root-src-')),
    )

    try {
      await writeFiles(root, {
        'node_modules/root-secret.server.ts':
          'export const secret = "root-nm-secret"\n',
        'entry.ts':
          "import { secret } from './node_modules/root-secret.server'\nconsole.log(secret)\n",
      })

      const { plugins, transformSpy } = createPluginsAndSpy(root, root, {
        behavior: 'mock',
        client: { excludeFiles: [] },
      })
      const entry = path.join(root, 'entry.ts')

      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        builder: { sharedPlugins: true },
        environments: {
          client: {
            build: { write: false, rollupOptions: { input: entry } },
          },
          ssr: {
            build: { write: false, rollupOptions: { input: entry } },
          },
        },
        plugins,
      })

      const clientOutput = await builder.build(builder.environments.client!)
      const clientChunks = Array.isArray(clientOutput)
        ? clientOutput.flatMap((out) => out.output)
        : 'output' in clientOutput
          ? clientOutput.output
          : []
      const clientCode = clientChunks
        .filter((item) => item.type === 'chunk')
        .map((chunk) => chunk.code)
        .join('\n')

      expect(clientCode).not.toContain('root-nm-secret')

      const transformedIds = transformSpy.mock.calls.map(([, id]) =>
        normalizePath(id),
      )
      expect(transformedIds).toContain(
        normalizePath(path.join(root, 'node_modules/root-secret.server.ts')),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 20_000)
})
