/**
 * Builds that reuse the plugins of an earlier build (Vite `createBuilder` with
 * the same inline config, Rsbuild `build()` again) are builds of their own; a
 * server environment built before the client's fails instead of producing a
 * server that answers no client call.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  StartBuildError,
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import type { StartBuild } from '../build-harness'
import type { Plugin, ViteBuilder } from 'vite'

test.each(startBundlers)(
  '%s: a second build compiles against the files as they are now',
  async (bundler) => {
    const first = await buildStart({
      bundler,
      samePlugins: true,
      files: {
        'lib.ts': `export const defineFn = () => ({ handler: (fn: () => string) => fn })\n`,
        'fns.ts': `import { defineFn } from './lib'
export const greet = defineFn().handler(() => 'MARK_HANDLER')
`,
        'entry.ts': `export { greet } from './fns'\n`,
      },
    })
    expect(first.client.where('MARK_HANDLER')).not.toBe('nowhere')
    const second = await first.rebuild({
      'lib.ts': `export { createServerFn as defineFn } from '@tanstack/react-start'\n`,
    })
    expect(second.client.where('MARK_HANDLER')).toBe('nowhere')
    expect((await second.ssr.run(`return await entry.greet()`)).result).toBe(
      'MARK_HANDLER',
    )
  },
)

const serverFirstPlugin: Plugin = {
  name: 'app:server-first',
  async buildApp(builder) {
    await builder.build(builder.environments.ssr!)
  },
}

test('a Vite build of the server environment before the client fails', async () => {
  const outcome = await buildStart({
    files: {
      'fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_GREETING')
`,
      'client-entry.ts': `export { greet } from './fns'\n`,
      'ssr-entry.ts': `export { greet } from './fns'\n${callByIdExports}`,
    },
    entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
    viteConfig: { plugins: [serverFirstPlugin] },
  }).then(
    async (build) => {
      const url = (await build.client.run(`return entry.greet.url`)).result
      const call = await build.ssr
        .run(
          `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
        )
        .then(
          ({ result }) => result,
          (error: unknown) => String(error),
        )
      return { built: true as const, call }
    },
    (error: unknown) => {
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      return { built: false as const, diagnostics: error.diagnostics }
    },
  )
  if (outcome.built) {
    expect.fail(
      `the build succeeded; a client call of the server fn gives ${JSON.stringify(outcome.call)}`,
    )
  }
  expectDiagnostic(outcome.diagnostics, { severity: 'error' })
})

test('vite: a second build of the server environment before the client fails', async () => {
  let serverFirst = false
  const plugin: Plugin = {
    name: 'app:server-first',
    async buildApp(builder) {
      if (serverFirst) {
        await builder.build(builder.environments.ssr!)
      }
    },
  }
  const first = await buildStart({
    samePlugins: true,
    files: {
      'fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_GREETING')
`,
      'entry.ts': `export { greet } from './fns'\n`,
    },
    viteConfig: { plugins: [plugin] },
  })
  expect(first.client.where('MARK_GREETING')).toBe('nowhere')
  serverFirst = true
  const second = await first.rebuild().then(
    () => null,
    (error: unknown) => {
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      return error.diagnostics
    },
  )
  if (second === null) {
    expect.fail('the second build, whose server built first, succeeded')
  }
  expectDiagnostic(second, { severity: 'error' })
})

test('vite: environments built by hand, client then server, are one build', async () => {
  const byHand = async (builder: ViteBuilder) => {
    await builder.build(builder.environments.client!)
    await builder.build(builder.environments.ssr!)
  }
  const callFromClient = async (build: StartBuild) => {
    const url = (await build.client.run(`return entry.greet.url`)).result
    return (
      await build.ssr.run(
        `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
      )
    ).result
  }
  const first = await buildStart({
    samePlugins: true,
    viteBuild: byHand,
    files: {
      'lib.ts': `export const defineFn = () => ({ handler: (fn: () => string) => fn })\n`,
      'fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { defineFn } from './lib'
export const greet = createServerFn().handler(async () => 'MARK_GREETING')
export const other = defineFn().handler(() => 'MARK_HANDLER')
`,
      'client-entry.ts': `export { greet, other } from './fns'\n`,
      'ssr-entry.ts': `export { greet, other } from './fns'\n${callByIdExports}`,
    },
    entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
  })
  expect(await callFromClient(first)).toBe('MARK_GREETING')
  expect(first.client.where('MARK_HANDLER')).not.toBe('nowhere')
  const second = await first.rebuild({
    'lib.ts': `export { createServerFn as defineFn } from '@tanstack/react-start'\n`,
  })
  expect(await callFromClient(second)).toBe('MARK_GREETING')
  expect(second.client.where('MARK_HANDLER')).toBe('nowhere')
})
