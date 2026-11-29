/**
 * Custom server fn ids in production builds through the public Start host (SPEC
 * J4.4, G4): server fns of one module given one id each reach their own
 * handler, `functionName` gives each its own id, and the project builds
 * correctly at another root.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { expectRelocatable } from '@tanstack/compiler-test-utils/determinism'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { closeAfterAll } from '../file-end'
import {
  callFromClient,
  callOnServer,
  createStartHost,
  inPage,
  serverFnUrls,
} from '../regression-helpers'
import type { StartCase, StartHost } from '../regression-helpers'

const serverFnModule = (name: string, value: string) =>
  `import { createServerFn } from '@tanstack/react-start'
export const ${name} = createServerFn().handler(async () => '${value}')
`

async function callBothWays(startCase: StartCase, fn: string, file: string) {
  const client = await callFromClient(startCase, fn, undefined, { file })
  expect(
    await callOnServer(startCase, fn, undefined, { file }),
    `${fn} called by server code`,
  ).toEqual(client)
  return client
}

describe('a custom generateFunctionId', () => {
  const namesReceived = new Set<string>()
  let host: StartHost
  const openHost = closeAfterAll()
  const cases: Record<string, StartCase> = {}

  beforeAll(async () => {
    host = await openHost(() =>
      createStartHost({
        serve: false,
        start: {
          serverFns: {
            generateFunctionId: ({
              filename,
              functionName,
            }: {
              filename: string
              functionName: string
            }) => {
              if (filename.includes('same-ids')) {
                return 'same-id'
              }
              if (filename.includes('named-ids')) {
                namesReceived.add(functionName)
                return `${filename.replace(/[^A-Za-z0-9]+/g, '-')}-${functionName.replace(/[^\x21-\x7e]/g, '_')}`
              }
              return undefined
            },
          },
        },
      }),
    )
    cases.several = await host.case({
      'same-ids.ts': `import { createServerFn } from '@tanstack/react-start'
export const a = createServerFn().handler(async () => 'from a')
export const b = createServerFn().handler(async () => 'from b')
export const c = createServerFn().handler(async () => 'from c')
`,
    })
    cases.named = await host.case({
      'named-ids.ts': `import { createServerFn } from '@tanstack/react-start'
export const first = { twice: createServerFn().handler(async () => 'the first twice') }
export const second = { twice: createServerFn().handler(async () => 'the second twice') }
export const third = { twice: createServerFn().handler(async () => 'the third twice') }
export const $dollar = createServerFn().handler(async () => 'dollar')
export const _under = createServerFn().handler(async () => 'under')
export const café = createServerFn().handler(async () => 'café')
export const again = { _under: createServerFn().handler(async () => 'under again') }
export const outer = {
  fn: createServerFn().handler(async () => 'in outer'),
  inner: { fn: createServerFn().handler(async () => 'in inner') },
}
`,
    })
    await host.preview()
  }, 60_000)

  test('giving one id to every server fn of a module: each reaches its own handler', async () => {
    expect(
      await serverFnUrls(cases.several!, 'module', { file: 'same-ids.ts' }),
    ).toHaveLength(3)
    const called: Record<string, unknown> = {}
    for (const name of ['a', 'b', 'c']) {
      called[name] = await callBothWays(
        cases.several!,
        `module.${name}`,
        'same-ids.ts',
      )
    }
    expect(called).toEqual({ a: 'from a', b: 'from b', c: 'from c' })
  })

  test('embedding functionName: server fns of one name in one module each reach their own handler', async () => {
    const calls = {
      first: 'module.first.twice',
      second: 'module.second.twice',
      third: 'module.third.twice',
      dollar: 'module.$dollar',
      under: 'module._under',
      underAgain: 'module.again._under',
      cafe: 'module.café',
      outer: 'module.outer.fn',
      inner: 'module.outer.inner.fn',
    }
    const urls = await inPage<Array<string>>(
      cases.named!,
      `return [${Object.values(calls).join(', ')}].map((fn) => fn.url)`,
      { file: 'named-ids.ts' },
    )
    expect(new Set(urls).size, urls.join(', ')).toBe(9)
    const called: Record<string, unknown> = {}
    for (const [name, fn] of Object.entries(calls)) {
      called[name] = await callFromClient(cases.named!, fn, undefined, {
        file: 'named-ids.ts',
      })
    }
    expect(called).toEqual({
      first: 'the first twice',
      second: 'the second twice',
      third: 'the third twice',
      dollar: 'dollar',
      under: 'under',
      underAgain: 'under again',
      cafe: 'café',
      outer: 'in outer',
      inner: 'in inner',
    })
  })

  test('functionName is the generated handler name of earlier versions', () => {
    expect([...namesReceived].sort()).toEqual(
      [
        '$dollar_createServerFn_handler',
        '_under_createServerFn_handler',
        'café_createServerFn_handler',
        'fn_createServerFn_handler',
        'fn_createServerFn_handler_1',
        'twice_createServerFn_handler',
        'twice_createServerFn_handler_1',
        'twice_createServerFn_handler_2',
        'under_createServerFn_handler_1',
      ].sort(),
    )
  })
})

describe('relocation', () => {
  test('the same project at another root compiles correctly: the client and the server agree on the id', async () => {
    await expectRelocatable(
      ['first root', 'second root'],
      async () => {
        const host = await closeAtEnd(() => createStartHost({ serve: false }))
        const startCase = await host.case({
          'fns.ts': serverFnModule('fn', 'from the server'),
        })
        await host.preview()
        return {
          urls: await serverFnUrls(startCase, 'module', { file: 'fns.ts' }),
          called: await callBothWays(startCase, 'module.fn', 'fns.ts'),
        }
      },
      {
        check: (result) => {
          expect(result.urls).toEqual([expect.any(String)])
        },
        portable: (result) => result.called,
      },
    )
  })
})
