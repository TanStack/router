/**
 * The generator fixtures (tests/generator/<name>): each route tree, loaded
 * with the real router, has the routes listed in generator-fixtures.ts (SPEC
 * J1.4); conflicting routes fail naming the files (J1.7).
 */
import fs from 'node:fs/promises'
import path, { join } from 'node:path'
import { parseSync } from 'vite'
import { describe, expect } from 'vitest'
import {
  captureThrow,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { Generator } from '../src'
import { test } from './test'
import {
  conflictingFiles,
  customTemplates,
  fixtureConfig,
  fixtureNames,
  prepareFixture,
  unformattedFooter,
} from './generator-fixture'
import { fileRoute, generate, read, rootRoute } from './app'
import { fixtureRoutes } from './generator-fixtures'
import { expectOnlyOwnedEdits } from './owned-edits'
import { routeCallOf } from './route-id'
import type { Fixtures } from './test'
import type { FixtureRoute } from './generator-fixtures'
import type { Config } from '../src'

/** Asserts that `written` has `template`'s `react` import and `Hello <routePath>!`, in any style. */
function expectTemplateApplied(
  template: string,
  routePath: string,
  written: string,
) {
  const imports = (code: string) =>
    parseSync('route.tsx', code)
      .program.body.filter(
        (node) =>
          node.type === 'ImportDeclaration' && node.source.value === 'react',
      )
      .flatMap((node) =>
        node.type === 'ImportDeclaration'
          ? node.specifiers.map((specifier) => ({
              kind: specifier.type,
              local: specifier.local.name,
              imported:
                specifier.type === 'ImportSpecifier'
                  ? specifier.imported.type === 'Identifier'
                    ? specifier.imported.name
                    : specifier.imported.value
                  : undefined,
            }))
          : [],
      )
  expect(imports(written)).toEqual(imports(template.split('%%')[0]!))
  expect(written).toContain(`Hello ${routePath}!`)
}

function fileModificationRoute(file: string) {
  const name = path.basename(file).replace(/(\.lazy)?\.tsx$/, '')
  return {
    constructor: file.endsWith('.lazy.tsx')
      ? 'createLazyFileRoute'
      : 'createFileRoute',
    id: `/(test)/${name.replaceAll('.', '/')}`,
  }
}

async function postprocess(
  withRouteTree: Fixtures['withRouteTree'],
  name: string,
  config: Config,
  before: Record<string, string>,
) {
  const routeFile = (file: string) =>
    fs.readFile(join(config.routesDirectory, file), 'utf8')
  switch (name) {
    case 'file-modification': {
      for (const [file, source] of Object.entries(before)) {
        const written = await routeFile(file)
        expect(routeCallOf(written), file).toEqual(fileModificationRoute(file))
        if (source !== '') {
          expectOnlyOwnedEdits(source, written)
        }
      }
      await withRouteTree(config.generatedRouteTree, async ({ renderAt }) => {
        expect(await renderAt('/bar')).toContain('Bar from its lazy file')
      })
      break
    }
    case 'custom-scaffolding': {
      for (const [file, routePath] of [
        ['index.tsx', '/'],
        ['api/bar.tsx', '/api/bar'],
        ['foo.lazy.tsx', '/foo'],
      ] as const) {
        expectTemplateApplied(
          file.endsWith('.lazy.tsx')
            ? customTemplates.lazyRouteTemplate
            : customTemplates.routeTemplate,
          routePath,
          await routeFile(file),
        )
      }
      await withRouteTree(config.generatedRouteTree, async ({ renderAt }) => {
        for (const url of ['/', '/api/bar', '/foo']) {
          expect(await renderAt(url)).toContain(`Hello ${url}!`)
        }
      })
      break
    }
    case 'route-groups': {
      await withRouteTree(config.generatedRouteTree, async ({ renderAt }) => {
        for (const page of ['about', 'xyz']) {
          const html = await renderAt(`/asdf/${page}`)
          expect(html).toContain('Hello /(foo)/asdf/(bar)/_layout!')
          expect(html).toContain(`Hello /(foo)/asdf/(bar)/_layout/${page}!`)
        }
      })
      break
    }
    case 'add-extensions-custom': {
      await withRouteTree(config.generatedRouteTree, ({ imports }) => {
        expect(new Set(imports.map(({ file }) => file)).size).toBe(3)
        for (const { specifier } of imports) {
          expect(specifier).toMatch(/[^.]\.js$/)
        }
      })
      break
    }
    case 'no-formatted-route-tree': {
      const tree = await fs.readFile(config.generatedRouteTree, 'utf8')
      expect(tree.split('\n')).toContain(unformattedFooter)
      break
    }
    case 'append-and-prepend': {
      const lines = (await fs.readFile(config.generatedRouteTree, 'utf8'))
        .split('\n')
        .filter((line) => line.trim() !== '')
      expect(lines.slice(0, 2)).toEqual(['// prepend1', '// prepend2'])
      expect(lines.slice(-2)).toEqual(['// append1', '// append2'])
      break
    }
  }
}

/** Routes of `treeFile` against `expected`; lazy files load only with their route (SPEC §5.3, §5.8). */
async function expectFixtureRoutes(
  withRouteTree: Fixtures['withRouteTree'],
  treeFile: string,
  expected: Record<string, FixtureRoute>,
) {
  await withRouteTree(treeFile, async (tree) => {
    const { router, fileOf, loadedFiles } = tree
    expect(
      Object.fromEntries(
        Object.values(router.routesById).map((route) => [
          route.id,
          [route.fullPath, route.parentRoute?.id ?? null, fileOf(route.id)],
        ]),
      ),
      'the routes of the fixture',
    ).toEqual(
      Object.fromEntries(
        Object.entries(expected).map(([id, [fullPath, parent, file]]) => [
          id,
          [fullPath, parent, file],
        ]),
      ),
    )
    const treeDir = path.dirname(await fs.realpath(treeFile))
    for (const [id, [, , , ...lazy]] of Object.entries(expected)) {
      if (lazy.length === 0) {
        continue
      }
      const route = router.routesById[id]!
      expect(
        loadedFiles().filter((file) => lazy.includes(file)),
        `the lazy files of ${id} loaded before the route is loaded`,
      ).toEqual([])
      await router.loadRouteChunk(route)
      expect(
        lazy.filter((file) => !loadedFiles().includes(file)),
        `the lazy files of ${id} not loaded with the route`,
      ).toEqual([])
      for (const file of lazy) {
        const { Route } = await tree.import(path.join(treeDir, file))
        if (Route) {
          const { id: _id, ...options } = Route.options
          for (const [key, value] of Object.entries(options)) {
            expect(
              route.options[key],
              `${id}'s ${key} after loading ${file}`,
            ).toBe(value)
          }
        }
      }
    }
  })
}

describe('generator fixtures', async () => {
  test.for(await fixtureNames())(
    'the "%s" fixture gets its routes',
    async (name, { copyFixture, withRouteTree }) => {
      const dir = await copyFixture(name)
      const config = {
        ...fixtureConfig(name, dir),
        tmpDir: path.join(dir, 'tmp'),
      }
      const before = await prepareFixture(name, dir)
      const generator = new Generator({ config, root: dir })
      const conflicting = conflictingFiles(name, dir)
      if (conflicting) {
        const error = await captureThrow(() => generator.run())
        for (const file of conflicting) {
          expectDiagnostic(error, {
            severity: 'error',
            root: dir,
            file,
          })
        }
        return
      }
      await generator.run()

      expect(fixtureRoutes[name], 'the routes of the fixture').toBeDefined()
      await expectFixtureRoutes(
        withRouteTree,
        config.generatedRouteTree,
        fixtureRoutes[name]!,
      )
      await postprocess(withRouteTree, name, config, before)
    },
  )
})

// Windows checkouts with `autocrlf`
describe('route files with CRLF line endings', () => {
  const routeFiles = {
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/index.tsx': fileRoute(
      '/',
      `{
  component: () => null,
}`,
    ),
    'src/routes/posts.$postId.tsx': fileRoute(
      '/posts/$postId',
      `{
  loader: () => 'post',
}`,
    ),
  }

  async function generateTwice(
    createApp: Fixtures['createApp'],
    observeRouteTree: Fixtures['observeRouteTree'],
    newline: string,
  ) {
    const files = Object.fromEntries(
      Object.entries(routeFiles).map(([file, code]) => [
        file,
        code.replaceAll('\n', newline),
      ]),
    )
    const root = await createApp(files)
    const runs = []
    for (const _run of [1, 2]) {
      const { generatedRouteTree } = await generate(root)
      runs.push({
        observed: await observeRouteTree(generatedRouteTree),
        routes: await Promise.all(
          Object.keys(files).map((file) => read(root, file)),
        ),
      })
    }
    return { files, runs }
  }

  test('gives the routes of LF sources, and a second run changes nothing', async ({
    createApp,
    observeRouteTree,
  }) => {
    const lf = await generateTwice(createApp, observeRouteTree, '\n')
    const crlf = await generateTwice(createApp, observeRouteTree, '\r\n')
    const [first, second] = crlf.runs
    expect(first!.observed).toEqual(lf.runs[0]!.observed)
    expect(second).toEqual(first)
    expect(first!.routes).toEqual(Object.values(crlf.files))
  })
})
