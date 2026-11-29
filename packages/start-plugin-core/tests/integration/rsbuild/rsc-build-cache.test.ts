/**
 * Rsbuild's persistent cache in an RSC build: a layer's module restored from
 * the cache is compiled again when what it imports changed, while the other
 * layer compiles the same file.
 */
import { expect, test } from 'vitest'
import { documentRootFile, routerFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildRscLinks } from '../../start-plugins'
import type { StartPluginOptions } from '../../start-plugins'

const rscEnabled: StartPluginOptions = { rsc: { enabled: true } }

const plainBase = `export const base = {
  handler: (fn: () => Promise<string>) => fn,
}
`
const builderBase = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`

function helper(importsFns: boolean): string {
  return importsFns
    ? `import { fromBase } from './fns'
export const h = async () => 'H' + String(await fromBase())
`
    : `export const h = async () => 'H'
`
}

const files = {
  'src/router.tsx': routerFile('@tanstack/react-router'),
  'src/routes/__root.tsx': documentRootFile,
  'src/utils/base.ts': plainBase,
  'src/utils/fns.ts': `import { base } from './base'
export const fromBase = base.handler(async () => 'MARK_FROM_BASE')
`,
  'src/utils/helper.ts': helper(false),
  'src/utils/ucServer.ts': `import { createServerFn } from '@tanstack/react-start'
import { h } from './helper'
export const getUc = createServerFn({ method: 'GET' }).handler(
  async () => 'UC:' + (await h()),
)
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { fromBase } from '~/utils/fns'
import { getUc } from '~/utils/ucServer'
export const Route = createFileRoute('/')({
  loader: async () => ({ a: String(await fromBase()), b: await getUc() }),
  component: Index,
})
function Index() {
  const data = Route.useLoaderData()
  return (
    <main>
      {data.a}|{data.b}
    </main>
  )
}
`,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({
    compilerOptions: { jsx: 'react-jsx', paths: { '~/*': ['./src/*'] } },
  }),
}

// One change set: `base` becomes a builder and RSC-only `helper.ts` newly imports `fns.ts`.
test("a layer's module restored from the cache is compiled again when what it imports changed, while the other layer compiles the file", async () => {
  const cold = await buildStart({
    bundler: 'rsbuild',
    files,
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: rscEnabled,
    rsbuildConfig: { performance: { buildCache: true } },
  })
  const warm = await cold.rebuild({
    'src/utils/base.ts': builderBase,
    'src/utils/helper.ts': helper(true),
  })
  const { url } = await warm.preview()
  const response = await fetch(url)
  expect(response.status).toBe(200)
  expect((await response.text()).replace(/<!-- -->/g, '')).toContain(
    'MARK_FROM_BASE|UC:HMARK_FROM_BASE',
  )
})
