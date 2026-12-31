import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import { ENTRY_POINTS } from '../src/constants'
import {
  createRsbuildEnvironmentPlan,
  createRsbuildResolvedEntryAliases,
} from '../src/rsbuild/planning'
import {
  createViteConfigPlan,
  createViteResolvedEntryAliases,
} from '../src/vite/planning'

const entryPaths = {
  client: '/app/src/client.tsx',
  server: '/app/src/server.ts',
  start: '/app/src/start.ts',
  router: '/app/src/router.tsx',
}
const outputDirectories = {
  clientOutputDirectory: 'dist/client',
  serverOutputDirectory: 'dist/server',
}

const plans = {
  Vite: (spaEnabled: boolean | undefined) =>
    createViteConfigPlan({
      ...outputDirectories,
      viteConfig: {},
      command: 'build',
      framework: 'react',
      entryAliases: createViteResolvedEntryAliases({ entryPaths }),
      serverFnProviderEnv: 'ssr',
      spaEnabled,
      optimizeDepsExclude: [],
      noExternal: [],
    }).resolve.alias,
  Rsbuild: (spaEnabled: boolean | undefined) =>
    createRsbuildEnvironmentPlan({
      ...outputDirectories,
      root: '/app',
      entryAliases: createRsbuildResolvedEntryAliases({ entryPaths }),
      publicBase: '/',
      serverFnProviderEnv: 'ssr',
      spaEnabled,
    }).environments.client!.resolve!.alias,
}

// Every other app would pay for the code that hydrates the shell.
test.each(['Vite', 'Rsbuild'] as const)(
  '%s adds the code for the shell in SPA mode only',
  (bundler) => {
    const plan = plans[bundler]
    const entries = {
      [ENTRY_POINTS.client]: entryPaths.client,
      [ENTRY_POINTS.server]: entryPaths.server,
      [ENTRY_POINTS.start]: entryPaths.start,
      [ENTRY_POINTS.router]: entryPaths.router,
    }
    expect(plan(undefined)).toEqual(entries)
    expect(plan(false)).toEqual(entries)
    expect(plan(true)).toEqual({
      ...entries,
      '@tanstack/router-core/isSpaMode':
        '@tanstack/router-core/isSpaMode-enabled',
    })
  },
)

test('a plugin can resolve what the alias for SPA mode leads to', async () => {
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    resolve: { alias: plans.Vite(true) },
    server: { middlewareMode: true, ws: false },
  })
  try {
    const { pluginContainer } = server.environments.client
    const resolved = await pluginContainer.resolveId(
      '@tanstack/router-core/isSpaMode',
    )
    expect(resolved?.id).toContain('isSpaMode/enabled')
    const again = await pluginContainer.resolveId(
      '@tanstack/router-core/isSpaMode-enabled',
    )
    expect(again?.id).toBe(resolved!.id)
  } finally {
    await server.close()
  }
})
