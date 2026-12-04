/**
 * Server fn ids of production builds are deterministic for an unchanged project
 * (SPEC J4.4, G4): built again with its files written in another order, every
 * server fn keeps its `url` and reaches its own handler.
 */
import { writeFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import {
  expectDeterministic,
  reorderedRecords,
} from '@tanstack/compiler-test-utils/determinism'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { callFromClient, createStartHost, inPage } from '../regression-helpers'
import type { StartCase } from '../regression-helpers'

const serverFnModule = (name: string, value: string) =>
  `import { createServerFn } from '@tanstack/react-start'
export const ${name} = createServerFn().handler(async () => '${value}')
`

const modules = {
  'a.ts': serverFnModule('a', 'from a'),
  'b.ts': serverFnModule('b', 'from b'),
  'c/a.ts': serverFnModule('a', 'from c/a'),
}
const index = `export { a } from './a'
export { b } from './b'
export { a as nestedA } from './c/a'
`

async function observe(startCase: StartCase) {
  const urls = await inPage<Record<string, string>>(
    startCase,
    `return { a: module.a.url, b: module.b.url, nestedA: module.nestedA.url }`,
    { file: 'index.ts' },
  )
  const called: Record<string, unknown> = {}
  for (const name of ['a', 'b', 'nestedA']) {
    called[name] = await callFromClient(
      startCase,
      `module.${name}`,
      undefined,
      {
        file: 'index.ts',
      },
    )
  }
  return { urls, called }
}

test('are deterministic for an unchanged project, whatever order its files are written in', async () => {
  const host = await closeAtEnd(() => createStartHost({ serve: false }))
  let startCase: StartCase | undefined
  const observations = await expectDeterministic(
    reorderedRecords(modules),
    async ({ record }) => {
      if (!startCase) {
        startCase = await host.case({ ...record, 'index.ts': index })
        await host.preview()
      } else {
        for (const [file, code] of Object.entries(record)) {
          await writeFile(startCase.file(file), code)
        }
        await host.preview({ rebuild: true })
      }
      return observe(startCase)
    },
  )
  const [first] = observations
  expect(new Set(Object.values(first!.urls)).size).toBe(3)
  expect(first!.called).toEqual({
    a: 'from a',
    b: 'from b',
    nestedA: 'from c/a',
  })
})
