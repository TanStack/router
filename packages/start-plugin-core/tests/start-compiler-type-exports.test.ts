/**
 * Type-only exports leave Start's output: a later Babel plugin (React Compiler) rejects an export of a type import
 * the compiler removed ("Export 'X' is not defined"). Route files: router-plugin code-splitter-type-exports.test.ts.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import babel from '@rolldown/plugin-babel'
// @ts-expect-error -- the preset ships no type declarations
import typescript from '@babel/preset-typescript'
import { closeAfterAll } from './file-end'
import {
  callFromClient,
  callOnServer,
  createStartHost,
  inPage,
} from './regression-helpers'
import type { StartHost } from './regression-helpers'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() =>
    createStartHost({
      plugins: [
        babel({
          presets: [[typescript, { allExtensions: true, isTSX: true }]],
        }),
      ],
    }),
  )
}, 60_000)
beforeAll(async () => {
  await host.page()
}, 60_000)

const rows = `export const readRows = () => [{ id: 1 }]
export type Row = { id: number }
export type Shape = { s: string }
export const label = 'MARK_LABEL'
`

const module = (
  imports: string,
  exports: string,
) => `import { createServerFn } from '@tanstack/react-start'
${imports}
${exports}
export const getRows = createServerFn().handler(async (): Promise<Array<Row>> => readRows())
`

const cases = [
  {
    name: '`export type { X }` of an inline type import',
    code: module(
      `import { readRows, type Row } from './rows'`,
      'export type { Row }',
    ),
    label: null,
  },
  {
    name: '`export default X` of an inline type import',
    code: module(
      `import { readRows, type Row } from './rows'`,
      'export default Row',
    ),
    label: null,
  },
  {
    name: '`export { type X, y }` of an inline type import (y stays)',
    code: module(
      `import { readRows, type Row } from './rows'
import { label } from './rows'`,
      'export { type Row, label }',
    ),
    label: 'MARK_LABEL',
  },
  {
    name: '`export type { X } from` and `export { y, type X } from` (y stays)',
    code: module(
      `import { readRows } from './rows'
import type { Row } from './rows'`,
      `export type { Shape } from './rows'
export { label, type Row as Alias } from './rows'`,
    ),
    label: 'MARK_LABEL',
  },
]

describe.each(cases)(
  'a module with $name, through a Babel plugin after Start',
  ({ code, label }) => {
    let written: ReturnType<StartHost['case']> | undefined
    const caseOf = async () =>
      (written ??= host.case({ 'module.tsx': code, 'rows.ts': rows }))

    test('works on the client', async () => {
      const startCase = await caseOf()
      expect(await callFromClient(startCase, 'module.getRows')).toEqual([
        { id: 1 },
      ])
      expect(await inPage(startCase, 'return module.label ?? null')).toBe(label)
    })

    test('works on the server', async () => {
      const startCase = await caseOf()
      expect(await callOnServer(startCase, 'module.getRows')).toEqual([
        { id: 1 },
      ])
      expect((await startCase.ssr()).label ?? null).toBe(label)
    })
  },
)
