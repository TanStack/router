// Rsbuild dev: a `tsconfig.json` edit that retargets a `paths` alias, while
// the old target still exists, compiles the importer against the new target
// (its resolution is the importer's dependency, as on Vite).
import { expect, test } from 'vitest'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'

const compileTimeout = 30_000

const tsconfig = (target: string) =>
  JSON.stringify({
    compilerOptions: { baseUrl: '.', paths: { '@/*': [`./src/${target}/*`] } },
  })

test("the importer's client output follows the alias to its new target", async () => {
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    files: {
      'tsconfig.json': tsconfig('plain'),
      'src/plain/start.ts': `export const createServerFn = () => ({ handler: <T>(fn: T) => fn })\n`,
      'src/start/start.ts': `export { createServerFn } from '@tanstack/react-start'\n`,
      'src/page.ts': `import { createServerFn } from '@/start'
export const page = createServerFn().handler(async () => 'MARK_PAGE')
`,
      'src/entry.ts': `import { page } from './page'
console.log(page)
`,
    },
  })
  const client = async () =>
    Object.values(await server.outputs('client')).join('\n')
  expect(server.errors).toEqual([])
  expect(await client()).toContain('MARK_PAGE')
  await server.edit({ 'tsconfig.json': tsconfig('start') })
  await server.settle()
  await expect
    .poll(client, { timeout: compileTimeout })
    .not.toContain('MARK_PAGE')
})
