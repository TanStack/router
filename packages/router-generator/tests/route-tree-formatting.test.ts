/** `enableRouteTreeFormatting: true`: Prettier formats the route tree only when it changed. */
import { expect, vi } from 'vitest'
import { Generator } from '../src'
import { configOf, fileRoute, read, rootRoute, save } from './app'
import { unformattedFooter } from './generator-fixture'
import { test } from './test'
import type * as Prettier from 'prettier'

const format = vi.hoisted(() => ({ calls: 0 }))

vi.mock('prettier', async (importOriginal) => {
  const prettier = await importOriginal<typeof Prettier>()
  return {
    ...prettier,
    format: (...args: Parameters<typeof prettier.format>) => {
      format.calls++
      return prettier.format(...args)
    },
  }
})

test('an unchanged route tree is not formatted again', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/index.tsx': fileRoute('/'),
  })
  const config = configOf(root, {
    enableRouteTreeFormatting: true,
    routeTreeFileFooter: [unformattedFooter],
  })
  const generator = new Generator({ config, root })
  const before = format.calls
  await generator.run()
  expect(format.calls - before).toBe(1)
  const tree = await read(root, 'src/routeTree.gen.ts')
  expect(tree).toContain('export const footer = { a: 1 }')
  expect(tree).not.toContain('{a:1}')

  await generator.run()
  await generator.run({ type: 'build' })
  expect(format.calls - before).toBe(1)
  expect(await read(root, 'src/routeTree.gen.ts')).toBe(tree)

  const added = await save(root, 'src/routes/about.tsx', fileRoute('/about'))
  await generator.run({ type: 'create', path: added })
  expect(format.calls - before).toBe(2)
  expect(await read(root, 'src/routeTree.gen.ts')).toContain('/about')
})
