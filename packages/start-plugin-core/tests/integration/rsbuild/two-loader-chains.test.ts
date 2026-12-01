/**
 * An Rsbuild build where one file is two SSR modules: its importer `a.ts`
 * gets it through Start's rule, `b.ts` through a user loader that runs first
 * and makes its server function a plain one. The server function stays
 * callable whichever module's loader finished last: cold, on the persistent
 * cache, after an edit, and with each importer removed in turn.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { callByIdExports, callByIdPrelude } from '../../build-harness'
import { buildStart } from '../../build-start'
import type { StartBuild } from '../../build-harness'

const fn = (
  mark: string,
) => `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(() => '${mark}')
`

const plain = (delay: number) => `module.exports = function () {
  const done = this.async()
  setTimeout(() => done(null, "export const fn = () => 'MARK_PLAIN'\\n"), ${delay})
}
`

const ssrEntry = (importers: Array<'a' | 'b'>) =>
  `${callByIdExports}${importers.map((i) => `export { ${i} } from './${i}'\n`).join('')}`

const files = {
  'src/fn.ts': fn('MARK_FN_1'),
  'src/a.ts': `import { fn } from './fn'\nexport const a = () => fn\n`,
  'src/b.ts': `import { fn } from './fn'\nexport const b = () => fn\n`,
  'src/entry.ts': `export { fn } from './fn'\n`,
  'src/ssr-entry.ts': ssrEntry(['a', 'b']),
  // the server function made a plain one: the module of `b.ts`'s import
  'plain.cjs': plain(0),
  'plain-late.cjs': plain(300),
  'delay.cjs': `module.exports = function (source) {
  const done = this.async()
  setTimeout(() => done(null, source), 300)
}
`,
}

/** The loader of `b.ts`'s import, and a delaying one of `a.ts`'s: `last` is the module whose loader finishes last. */
function rulesFor(last: 'a' | 'b') {
  return (
    config: { context?: string; module: { rules?: Array<unknown> } },
    { environment }: { environment: { name: string } },
  ) => {
    if (environment.name !== 'ssr') {
      return
    }
    const loader = (name: string) => path.join(config.context!, name)
    ;(config.module.rules ??= []).push(
      {
        test: /fn\.ts$/,
        issuer: /[\\/]b\.ts$/,
        enforce: 'pre',
        use: [loader(last === 'b' ? 'plain-late.cjs' : 'plain.cjs')],
      },
      ...(last === 'a'
        ? [
            {
              test: /fn\.ts$/,
              issuer: /[\\/]a\.ts$/,
              enforce: 'pre',
              use: [loader('delay.cjs')],
            },
          ]
        : []),
    )
  }
}

async function call(build: StartBuild): Promise<unknown> {
  const url = (await build.client.run(`return entry.fn.url`)).result as string
  try {
    return (
      await build.ssr.run(
        `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
      )
    ).result
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

describe('rsbuild build: one file as two SSR modules, one declaring its server function', () => {
  test.for(['a', 'b'] as const)(
    'the module of %s.ts finished last: cold, warm, edited, each importer removed',
    async (last) => {
      const cold = await buildStart({
        bundler: 'rsbuild',
        files,
        entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        rsbuildConfig: {
          performance: { buildCache: true },
          tools: { rspack: rulesFor(last) },
        } as never,
      })
      expect(await call(cold)).toBe('MARK_FN_1')
      const warm = await cold.rebuild()
      expect(await call(warm)).toBe('MARK_FN_1')
      const edited = await warm.rebuild({ 'src/fn.ts': fn('MARK_FN_2') })
      expect(await call(edited)).toBe('MARK_FN_2')
      const withoutA = await edited.rebuild({
        'src/ssr-entry.ts': ssrEntry(['b']),
      })
      // (the client still calls it: its provider, built from the file, declares it)
      expect(await call(withoutA)).toBe('MARK_FN_2')
      const withoutB = await withoutA.rebuild({
        'src/ssr-entry.ts': ssrEntry(['a']),
      })
      expect(await call(withoutB)).toBe('MARK_FN_2')
    },
  )
})
