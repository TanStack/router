// Rsbuild on the persistent cache: a compilation whose inputs are unchanged
// builds nothing again, Start's generated modules included; a dev server
// restarts on a cache a dev session wrote.
import { describe, expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { rsbuildEntries } from '../route-css-cases'
import type { RsbuildPlugin } from '@rsbuild/core'

/** The modules built after `finishMake` began (what a plugin builds again), since the last `take`. */
function lateBuilds() {
  const built: Array<string> = []
  const plugin: RsbuildPlugin = {
    name: 'test:late-builds',
    setup(api) {
      api.onAfterCreateCompiler(({ compiler }) => {
        const all = 'compilers' in compiler ? compiler.compilers : [compiler]
        for (const one of all) {
          one.hooks.thisCompilation.tap('test:late-builds', (compilation) => {
            let late = false
            one.hooks.finishMake.tap(
              { name: 'test:late-builds', stage: -100_000 },
              (finishing) => {
                if (finishing === compilation) {
                  late = true
                }
              },
            )
            compilation.hooks.buildModule.tap('test:late-builds', (module) => {
              if (late) {
                const resource = (module as { resource?: string }).resource
                built.push(
                  `${one.name}: ${(resource ?? module.identifier()).split(/[\\/]/).pop()}`,
                )
              }
            })
          })
        }
      })
    },
  }
  return { plugin, take: () => built.splice(0) }
}

const routes = {
  ...rsbuildEntries,
  'src/routes/__root.tsx': documentRootFile,
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_GREET')
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { greet } from '../fns'
export const Route = createFileRoute('/')({
  loader: () => greet(),
  component: () => <p>MARK_INDEX</p>,
})
`,
}

describe('rsbuild on the persistent cache, unchanged sources', () => {
  test('a build on the cache builds no module again', async () => {
    const late = lateBuilds()
    const cold = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: {
        plugins: [late.plugin],
        performance: { buildCache: true },
      },
      files: routes,
    })
    late.take()
    await cold.rebuild({})
    expect(late.take()).toEqual([])
  })

  test('a dev server restarted on the cache builds no module again', async () => {
    const late = lateBuilds()
    const first = await startRsbuildStartDevServer({
      config: { plugins: [late.plugin], performance: { buildCache: true } },
      files: routes,
    })
    await first.settle()
    await first.stop()
    late.take()
    const server = await first.restart()
    await server.settle()
    expect(late.take()).toEqual([])
  })
})

describe('rsbuild dev on a cache a dev session wrote', () => {
  test('a dev server removes an import, then edits a route: a dev server restarted on the cache compiles', async () => {
    const index = `import { createFileRoute } from '@tanstack/react-router'
import { greet } from '../fns'
import { dep } from '../dep'
export const Route = createFileRoute('/')({
  loader: () => greet(),
  component: () => <p>MARK_INDEX{String(dep)}</p>,
})
`
    const first = await startRsbuildStartDevServer({
      config: { performance: { buildCache: true } },
      files: {
        ...routes,
        'src/dep.ts': `import { z } from 'zod'\nexport const dep = z.string().describe('MARK_ZOD')\n`,
        'src/routes/index.tsx': index,
      },
    })
    await first.settle()
    await first.edit({ 'src/dep.ts': `export const dep = 'MARK_PLAIN'\n` })
    await first.edit({ 'src/routes/index.tsx': `${index}// edited\n` })
    expect(first.errors).toEqual([])
    await first.stop()
    const server = await first.restart()
    await server.settle()
    expect(server.errors).toEqual([])
  })
})
