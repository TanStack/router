/**
 * Regression test for #7912: when another framework (such as Astro) shares
 * Vite's `client` environment and builds it a second time with its own
 * entries, Start's manifest capture plugin must ignore non-Start client
 * builds and keep the Start client manifest intact.
 */
import path from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import { appFiles, createStartApp } from './start-app'

const timeout = 60_000

test(
  'ignores a subsequent multi-entry build of the shared client environment',
  async () => {
    const app = await createStartApp(
      appFiles({
        'src/island-header.ts': `export const header = 'ISLAND_HEADER'\nconsole.log(header)\n`,
        'src/island-client.ts': `export const renderer = 'ISLAND_CLIENT'\nconsole.log(renderer)\n`,
      }),
    )

    const { tanstackStart } = await import(
      new URL('../../../react-start/dist/esm/plugin/vite.js', import.meta.url)
        .href
    )

    const builder = await createBuilder({
      root: app.root,
      configFile: false,
      logLevel: 'error',
      plugins: [tanstackStart()],
    })

    const clientEnv = builder.environments.client
    const serverEnv = builder.environments.ssr
    if (!clientEnv || !serverEnv) {
      throw new Error('Expected client and ssr environments')
    }

    // 1. Build Start's own client entry.
    await builder.build(clientEnv)

    // 2. Build a separate multi-entry bundle in the same `client` environment
    //    (e.g. Astro building its hydrated island + renderer entries).
    const originalInput = clientEnv.config.build.rolldownOptions.input
    clientEnv.config.build.rolldownOptions.input = {
      header: path.join(app.root, 'src/island-header.ts'),
      renderer: path.join(app.root, 'src/island-client.ts'),
    }
    try {
      await builder.build(clientEnv)
    } finally {
      clientEnv.config.build.rolldownOptions.input = originalInput
    }

    // 3. Build Start's server environment, which consumes the captured manifest.
    await builder.build(serverEnv)

    const serverCode = await app.read('dist/server/server.js')
    expect(serverCode).toContain('index-')
    expect(serverCode).not.toContain('island-header')
    expect(serverCode).not.toContain('island-client')
  },
  timeout,
)

test(
  'captures a custom Start client entry when a non-Start build runs first in the shared client environment',
  async () => {
    const app = await createStartApp(
      appFiles({
        'src/client.tsx': `import { StartClient } from '@tanstack/react-start/client'\nimport { hydrateRoot } from 'react-dom/client'\nhydrateRoot(document, <StartClient />)\n`,
        'src/island-header.ts': `export const header = 'ISLAND_HEADER'\nconsole.log(header)\n`,
        'src/island-client.ts': `export const renderer = 'ISLAND_CLIENT'\nconsole.log(renderer)\n`,
      }),
    )

    const { tanstackStart } = await import(
      new URL('../../../react-start/dist/esm/plugin/vite.js', import.meta.url)
        .href
    )

    const builder = await createBuilder({
      root: app.root,
      configFile: false,
      logLevel: 'error',
      plugins: [tanstackStart()],
    })

    const clientEnv = builder.environments.client
    const serverEnv = builder.environments.ssr
    if (!clientEnv || !serverEnv) {
      throw new Error('Expected client and ssr environments')
    }

    // 1. Run a non-Start multi-entry build first in the shared `client` environment.
    const originalInput = clientEnv.config.build.rolldownOptions.input
    clientEnv.config.build.rolldownOptions.input = {
      header: path.join(app.root, 'src/island-header.ts'),
      renderer: path.join(app.root, 'src/island-client.ts'),
    }
    try {
      await builder.build(clientEnv)
    } finally {
      clientEnv.config.build.rolldownOptions.input = originalInput
    }

    // 2. Build Start's own client entry.
    await builder.build(clientEnv)

    // 3. Build Start's server environment, which consumes the captured manifest.
    await builder.build(serverEnv)

    const serverCode = await app.read('dist/server/server.js')
    expect(serverCode).toContain('index-')
    expect(serverCode).not.toContain('island-header')
    expect(serverCode).not.toContain('island-client')
  },
  timeout,
)
