/**
 * Start's route tree footer in development, the same on both bundlers: a
 * function-form `router.routeTreeFileFooter` gives its lines at every print
 * of the route tree, after Start's register block, as a router app's own
 * footer function does (Start's Vite plugin printed its first result for the
 * whole session).
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startDevServer } from '../dev-server'
import { startRsbuildStartDevServer } from '../rsbuild-dev-server'

const timeout = 60_000

describe.each(['vite', 'rsbuild'] as const)('%s dev', (bundler) => {
  test(
    'a function-form routeTreeFileFooter gives its current lines at every print of the route tree',
    async () => {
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
      // (bounded: a correct generator prints within a second)
      await expect
        .poll(tree, { timeout: 20_000 })
        .toContain('MARK_FOOTER_FIRST')
      line = 'MARK_FOOTER_NEXT'
      await server.write({
        'src/routes/later.tsx': `import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/later')({})
`,
      })
      await expect.poll(tree, { timeout: 20_000 }).toContain(`'/later'`)
      expect(await tree()).toContain('// MARK_FOOTER_NEXT')
    },
    timeout,
  )
})
