/**
 * A function-form `router.routeTreeFileFooter` gives its lines at every print
 * of the route tree in development, after Start's register block, on both
 * bundlers.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startDevServer } from '../dev-server'
import { startRsbuildStartDevServer } from '../rsbuild-dev-server'

describe.each(['vite', 'rsbuild'] as const)('%s dev', (bundler) => {
  test('a function-form routeTreeFileFooter gives its current lines at every print of the route tree', async () => {
    let line = 'MARK_FOOTER_FIRST'
    const start = {
      router: { routeTreeFileFooter: () => [`// ${line}`] },
    }
    const server =
      bundler === 'vite'
        ? await startDevServer({ files: {}, start })
        : await startRsbuildStartDevServer({
            files: { 'src/entry.ts': `export {}\n` },
            start,
          })
    const tree = () =>
      readFile(path.join(server.root, 'src/routeTree.gen.ts'), 'utf8').catch(
        () => '',
      )
    await expect.poll(tree, { timeout: 20_000 }).toContain('MARK_FOOTER_FIRST')
    line = 'MARK_FOOTER_NEXT'
    await server.write({
      'src/routes/later.tsx': `import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/later')({})
`,
    })
    await expect.poll(tree, { timeout: 20_000 }).toContain(`'/later'`)
    expect(await tree()).toContain('// MARK_FOOTER_NEXT')
  })
})
