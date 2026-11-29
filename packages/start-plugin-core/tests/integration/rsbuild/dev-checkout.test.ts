// Rsbuild dev, a checkout: files that read each other land in separate watcher
// batches while the first one compiles; each module ends compiled against the
// final files.
import { writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { RsbuildPlugin, Rspack } from '@rsbuild/core'

const compileTimeout = 30_000

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const clientCode = async (server: RsbuildDevServer) =>
  Object.values(await server.outputs('client')).join('\n')

const plainL = `export const base = { handler: (fn: () => Promise<string>) => fn }\n`
const builderL = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`
/** `src/lib/a.ts` builds `a` on `l.ts`'s `base` and exports `b`. */
const plainA = `import { base } from './l'
export const a = base.handler(async () => 'MARK_A')
export const b = { handler: (fn: () => Promise<string>) => fn }
`
const builderA = `import { createServerFn } from '@tanstack/react-start'
import { base } from './l'
export const a = base.handler(async () => 'MARK_A')
export const b = createServerFn()
`

/** `page.ts` builds on `a.ts`'s `b`; `importers` more modules on `l.ts`'s `base`. */
function checkoutApp(importers: number) {
  const extra = Array.from({ length: importers }, (_, i) => `u${i}`)
  return {
    'src/lib/l.ts': plainL,
    'src/lib/a.ts': plainA,
    'src/page.ts': `import { b } from './lib/a'
export const page = b.handler(async () => 'MARK_PAGE')
`,
    ...Object.fromEntries(
      extra.map((name) => [
        `src/${name}.ts`,
        `import { base } from './lib/l'
export const ${name} = base.handler(async () => 'MARK_U')
`,
      ]),
    ),
    'src/entry.ts': `import { a } from './lib/a'
import { page } from './page'
${extra.map((name) => `import { ${name} } from './${name}'`).join('\n')}
console.log(a, page${extra.map((name) => `, ${name}`).join('')})
`,
  }
}

/** Once armed, writes `builderA` from the first `watchRun` that has `src/lib/l.ts`, as a code generator would. */
function writeOnWatchRun(): RsbuildPlugin & { arm: () => void } {
  let armed = false
  return {
    name: 'test:write-on-watch-run',
    arm: () => {
      armed = true
    },
    setup(api) {
      api.modifyRspackConfig((config) => {
        config.plugins.push({
          apply(compiler: Rspack.Compiler) {
            compiler.hooks.watchRun.tap(
              { name: 'test:write-on-watch-run', stage: -100 },
              (c) => {
                const root = api.context.rootPath
                const l = path.join(root, 'src/lib/l.ts')
                if (
                  armed &&
                  [...(c.modifiedFiles ?? [])].some(
                    (file) => path.normalize(file) === l,
                  )
                ) {
                  armed = false
                  writeFileSync(path.join(root, 'src/lib/a.ts'), builderA)
                }
              },
            )
          },
        })
      })
    },
  }
}

describe('Rsbuild dev: a dependent saved while its dependency is invalidated', () => {
  test.for([
    { name: 'one importer of the dependency', importers: 0 },
    { name: '300 importers of the dependency', importers: 300 },
  ])('still re-plans its importers ($name)', async ({ importers }) => {
    const writer = writeOnWatchRun()
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      config: { plugins: [writer] },
      files: checkoutApp(importers),
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_PAGE')
    writer.arm()
    await server.write({ 'src/lib/l.ts': builderL })
    await server.settle()
    expect(server.errors).toEqual([])
    const output = await clientCode(server)
    expect(output).not.toContain('MARK_A')
    expect(output).not.toContain('MARK_PAGE')
  })

  // `a.ts` lands between the truncation of `l.ts` and its text.
  test('still re-plans its importers when the dependency is saved in place', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: checkoutApp(0),
    })
    expect(server.errors).toEqual([])
    for (const gap of [5, 10, 15, 20]) {
      expect(await clientCode(server)).toContain('MARK_PAGE')
      const l = await open(path.join(server.root, 'src/lib/l.ts'), 'r+')
      try {
        await l.truncate(0)
        await sleep(gap)
        await server.write({ 'src/lib/a.ts': builderA })
        await sleep(5)
        await l.write(builderL, 0)
      } finally {
        await l.close()
      }
      await server.settle()
      expect(server.errors).toEqual([])
      const output = await clientCode(server)
      expect(output, `${gap} ms apart`).not.toContain('MARK_A')
      expect(output, `${gap} ms apart`).not.toContain('MARK_PAGE')
      await server.edit({ 'src/lib/a.ts': plainA })
      await server.edit({ 'src/lib/l.ts': plainL })
    }
  })

  test('re-plans its importers when the edits compile one at a time', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: checkoutApp(0),
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_PAGE')
    await server.edit({ 'src/lib/l.ts': builderL })
    await server.edit({ 'src/lib/a.ts': builderA })
    expect(server.errors).toEqual([])
    const output = await clientCode(server)
    expect(output).not.toContain('MARK_A')
    expect(output).not.toContain('MARK_PAGE')
  })
})
