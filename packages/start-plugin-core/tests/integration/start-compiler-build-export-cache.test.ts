/**
 * Build-mode export caches of the Start compiler in production builds: each
 * importer of a builder through a re-export chain calls its server fn by RPC,
 * with no server-only module in the client. The chain's importers compile in a
 * fixed order, as the app's import graph orders them.
 */
import { describe, expect, test } from 'vitest'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { callFromClient, createStartHost } from '../regression-helpers'

const head = `import { createServerFn } from '@tanstack/react-start'\n`

async function expectImportersThroughRpc(reExports: Record<string, string>) {
  const [first, ...others] = Object.keys(reExports).map((file) =>
    file.replace(/\.ts$/, ''),
  )
  const host = await closeAtEnd(() => createStartHost({ serve: false }))
  const startCase = await host.case({
    'd.ts': `${head}export const base = createServerFn()`,
    'db.server.ts': `export const db = { x: () => 'from the server' }\n`,
    ...reExports,
    'via-a.tsx': `import { base } from './${first}'
import { db } from './db.server'
export const viaA = base.handler(async () => db.x())
${others.map((name) => `export { via as via_${name} } from './later/via-${name}'`).join('\n')}
`,
    ...Object.fromEntries(
      others.map((name) => [
        `later/via-${name}.tsx`,
        `import { base } from '../${name}'
import { db } from '../db.server'
export const via = base.handler(async () => db.x())
`,
      ]),
    ),
  })
  const { build } = await host.preview()
  const serverOnlyFile = startCase.file('db.server.ts')
  const clientModules = build.environments.client!.chunks.flatMap(
    (chunk) => chunk.moduleIds,
  )
  expect(
    clientModules.filter((id) => id.split('?')[0] === serverOnlyFile),
    'the server-only module in the client build',
  ).toEqual([])
  for (const name of ['viaA', ...others.map((other) => `via_${other}`)]) {
    expect(
      await callFromClient(startCase, `module.${name}`, undefined, {
        file: 'via-a.tsx',
      }),
      name,
    ).toBe('from the server')
  }
}

describe('server code in the client bundle', () => {
  test('importers through an export * chain call their server fn through its RPC', async () => {
    await expectImportersThroughRpc({
      'a.ts': `export * from './b'`,
      'b.ts': `export * from './d'`,
    })
  })

  test.each<{ name: string; reExports: Record<string, string> }>([
    {
      name: 'diamonds',
      reExports: {
        'a.ts': `export * from './b'
export * from './c'`,
        'b.ts': `export * from './d'`,
        'c.ts': `export * from './d'`,
      },
    },
    {
      name: 'cycles',
      reExports: {
        'a.ts': `export * from './b'
export * from './d'`,
        'b.ts': `export * from './a'`,
      },
    },
  ])(
    'export * $name do not poison the build-mode export cache',
    async ({ reExports }) => {
      await expectImportersThroughRpc(reExports)
    },
  )
})
