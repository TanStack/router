/**
 * Start builds are deterministic (SPEC G4, J4.4): the same app at the same root
 * gives the same output and server fn ids when built again or discovered in
 * another order; another root builds correctly with its own ids.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import {
  expectDeterministic,
  expectRelocatable,
} from '@tanstack/compiler-test-utils/determinism'
import { closeAfterAll } from '../file-end'
import {
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import type { StartBuild } from '../build-harness'

const appFiles: Record<string, string> = {
  'src/a.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_A')
`,
  'src/b.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_B')
export const lazy = () => import('./lazy')
`,
  'src/lazy.ts': `export const lazy = () => 'MARK_LAZY'\n`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => 'MARK_COMPONENT',
})
`,
}

function entryModule(order: Array<'a' | 'b'>, env: 'client' | 'ssr') {
  return `${order
    .map(
      (name) =>
        `export { greet as greet${name.toUpperCase()}${name === 'b' ? ', lazy' : ''} } from './${name}'`,
    )
    .join('\n')}
export { getRouter } from './router'
${env === 'ssr' ? callByIdExports : ''}`
}

const entries = (order: Array<'a' | 'b'>, ssrOrder = order) => ({
  'src/client-entry.ts': entryModule(order, 'client'),
  'src/ssr-entry.ts': entryModule(ssrOrder, 'ssr'),
})

const collisionBarrels = Object.fromEntries(
  (['a', 'b'] as const).flatMap((name) =>
    Array.from({ length: 8 }, (_, index) => [
      `src/discover-${name}-${index}.ts`,
      `export * from './${index === 7 ? name : `discover-${name}-${index + 1}`}'`,
    ]),
  ),
)
const collisionEntries = (order: Array<'a' | 'b'>) =>
  Object.fromEntries(
    Object.entries(entries(order)).map(([file, code]) => [
      file,
      code.replace(`from './${order[1]}'`, `from './discover-${order[1]}-0'`),
    ]),
  )

const entry = { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' }

async function observe(build: StartBuild) {
  const urls = (
    await build.client.run(
      `return { a: entry.greetA.url, b: entry.greetB.url }`,
    )
  ).result as { a: string; b: string }
  const { result } = await build.ssr.run(`${callByIdPrelude}
const ids = {
  a: serverFnId(${JSON.stringify(urls.a)}),
  b: serverFnId(${JSON.stringify(urls.b)}),
}
return {
  ids,
  ssrIds: { a: serverFnId(entry.greetA), b: serverFnId(entry.greetB) },
  results: { a: await callById(ids.a), b: await callById(ids.b) },
}`)
  return result as {
    ids: { a: string; b: string }
    ssrIds: unknown
    results: unknown
  }
}

function expectAgreement(observation: Awaited<ReturnType<typeof observe>>) {
  expect(observation.ids.a).not.toBe(observation.ids.b)
  expect(observation.ssrIds).toEqual(observation.ids)
  expect(observation.results).toEqual({ a: 'MARK_A', b: 'MARK_B' })
}

describe.each(startBundlers)('%s build', (bundler) => {
  test('the same app built again at the same root gives the same ids and results, and the same ids in another discovery order', async () => {
    const first = await buildStart({
      bundler,
      files: { ...appFiles, ...entries(['a', 'b']) },
      entry,
    })
    const firstObservation = await observe(first)
    expectAgreement(firstObservation)
    // Equal bytes and chunk names are not required (SPEC §8).
    const again = await first.rebuild()
    expect(await observe(again)).toEqual(firstObservation)
    await expectDeterministic(
      [
        firstObservation,
        await observe(await again.rebuild(entries(['b', 'a']))),
      ],
      (observation) => observation,
    )
  })

  test('the same app at another root builds correctly: within each build the client ids run their handlers', async () => {
    const builds: Record<string, StartBuild> = {}
    await expectRelocatable(
      ['first', 'second'],
      async (name) => {
        builds[name] = await buildStart({
          bundler,
          files: { ...appFiles, ...entries(['a', 'b']) },
          entry,
        })
        return observe(builds[name])
      },
      {
        check: expectAgreement,
        portable: (observation) => observation.results,
      },
    )
    expect(builds.first!.client.root).not.toBe(builds.second!.client.root)
  })

  describe('colliding custom ids', () => {
    let oppositeEnvironments: Awaited<ReturnType<typeof observe>>
    let first: Awaited<ReturnType<typeof observe>>
    let reordered: Awaited<ReturnType<typeof observe>>
    const opening = closeAfterAll()
    beforeAll(async () => {
      const build = await opening(() =>
        buildStartShared({
          bundler,
          files: {
            'src/a.ts': appFiles['src/a.ts']!,
            'src/b.ts': appFiles['src/b.ts']!,
            'src/lazy.ts': appFiles['src/lazy.ts']!,
            ...collisionBarrels,
            ...entries(['a', 'b'], ['b', 'a']),
          },
          entry,
          start: { serverFns: { generateFunctionId: () => 'same-id' } },
        }),
      )
      oppositeEnvironments = await observe(build)
      first = await observe(await build.rebuild(collisionEntries(['a', 'b'])))
      reordered = await observe(
        await build.rebuild(collisionEntries(['b', 'a'])),
      )
    }, 60_000)

    test('each client id runs its own handler in the SSR build in either discovery order', () => {
      for (const observation of [oppositeEnvironments, first, reordered]) {
        expectAgreement(observation)
        expect(new Set(Object.values(observation.ids))).toEqual(
          new Set(['same-id', 'same-id_1']),
        )
      }
    })

    test('fresh builds keep the function-to-id mapping when discovery order reverses', () => {
      expect(reordered.ids).toEqual(first.ids)
    })
  })
})
