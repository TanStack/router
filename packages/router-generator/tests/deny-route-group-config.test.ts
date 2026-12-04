/**
 * A route file named like a route group (`(group).tsx`, undocumented) never
 * fails silently (SPEC §2.2, G5): a failed run naming the file, a diagnostic
 * naming it and a tree that loads, or correct routing.
 */
import path from 'node:path'
import { describe, expect } from 'vitest'
import {
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { Generator } from '../src'
import { configOf, fileRoute, rootRoute } from './app'
import { test } from './test'
import type { Fixtures } from './test'

function page(text: string) {
  return fileRoute('/', `{ component: () => ${JSON.stringify(text)} }`)
}

async function expectGroupRouting(
  withRouteTree: Fixtures['withRouteTree'],
  treeFile: string,
  indexUrl: string,
) {
  await withRouteTree(treeFile, async ({ router, renderAt }) => {
    expect(
      Object.values(router.routesById)
        .map((route) => route.fullPath)
        .filter((fullPath) => fullPath.includes('(group)')),
      'the full paths that name the group',
    ).toEqual([])
    expect(await renderAt('/about')).toContain('about page')
    expect(await renderAt(indexUrl)).toContain('group index page')
  })
}

async function generateApp(
  createApp: Fixtures['createApp'],
  files: Record<string, string>,
) {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/about.tsx': page('about page'),
    ...Object.fromEntries(
      Object.entries(files).map(([file, code]) => [`src/routes/${file}`, code]),
    ),
  })
  const config = configOf(root, { disableLogging: false })
  const { result: error, diagnostics } = await captureDiagnostics(() =>
    new Generator({ config, root }).run().then(
      () => undefined,
      (e: unknown) => e as Error,
    ),
  )
  return { root, config, error, diagnostics }
}

describe('route files named like a route group', () => {
  const testCases = [
    { name: 'flat-flat', group: '(group).tsx', index: '(group).index.tsx' },
    { name: 'nested-flat', group: '(group).tsx', index: '(group)/index.tsx' },
    {
      name: 'flat-nested',
      group: 'nested/(group).tsx',
      index: 'nested/(group).index.tsx',
    },
    {
      name: 'nested-nested',
      group: 'nested/(group).tsx',
      index: 'nested/(group)/index.tsx',
    },
  ]

  // On main, the error names the file relative to the routes directory (SPEC §5.7).
  test.for(testCases)(
    'a (group).tsx route file is reported by name or routes correctly: $name',
    async ({ group, index }, { createApp, withRouteTree }) => {
      const { root, config, error, diagnostics } = await generateApp(
        createApp,
        {
          [group]: page('group layout'),
          [index]: page('group index page'),
        },
      )
      const file = path.join('src/routes', group)
      if (error) {
        expectDiagnostic(error, { file, root })
        return
      }
      const reported = findDiagnostics(diagnostics, {
        severity: ['error', 'warning'],
        file,
        root,
      })
      if (reported.length > 0) {
        await withRouteTree(config.generatedRouteTree, () => {})
        return
      }
      await expectGroupRouting(
        withRouteTree,
        config.generatedRouteTree,
        group.startsWith('nested/') ? '/nested/' : '/',
      )
    },
  )

  test.for(['(app)-json.tsx', '(docs)_ts.tsx'])(
    'a route file named %s, a group followed by more than an extension, generates',
    async (name, { createApp }) => {
      const { root, config, error } = await generateApp(createApp, {
        [name]: fileRoute(`/${name.replace(/\.tsx$/, '')}`),
      })
      expect(error).toBeUndefined()
      const generator = new Generator({ config, root })
      await generator.run()
      expect([...generator.getRoutesByFileMap().keys()]).toContain(
        path.join(root, 'src/routes', name).replaceAll('\\', '/'),
      )
    },
  )

  test('a route group directory routes correctly', async ({
    createApp,
    withRouteTree,
  }) => {
    const { config, error, diagnostics } = await generateApp(createApp, {
      '(group)/index.tsx': page('group index page'),
    })
    expect(error).toBeUndefined()
    expect(
      diagnostics.filter((diagnostic) => diagnostic.severity !== 'info'),
    ).toEqual([])
    await expectGroupRouting(withRouteTree, config.generatedRouteTree, '/')
  })
})
