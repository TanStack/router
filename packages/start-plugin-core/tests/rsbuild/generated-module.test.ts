/**
 * The modules Start generates for an Rsbuild compiler (the server-fn
 * resolver, the Start manifest) are found in a compilation by their
 * resource as Rspack spells it, which is not how Start builds their path:
 * on Windows the path is `${root}/node_modules/.virtual/…` with the root's
 * backslashes, and the resource has backslashes throughout; a `#` in the
 * app's path is escaped in the resource (#9038).
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { VIRTUAL_MODULES } from '@tanstack/start-server-core/virtual-modules'
import { contentDigest } from '@tanstack/router-generator'
import {
  GENERATED_FIELD,
  GeneratedIndex,
  buildGenerated,
  generatedTarget,
} from '../../src/rsbuild/generated-module'
import { virtualPath } from '../../src/rsbuild/planning'
import { serverFnResolverRebuild } from '../../src/rsbuild/server-fn-resolver-rebuild'
import type { Rspack } from '@rsbuild/core'

/** Rspack's escape of a `#` in a resource (a zero-width space before it). */
const escapedHash = `${String.fromCharCode(0x200b)}#`

const shapes = [
  {
    name: 'a Windows root',
    root: 'C:\\Users\\dev\\app',
    resourceOf: (file: string) => path.win32.normalize(file),
  },
  {
    name: 'a Windows root with a #',
    root: 'C:\\Users\\dev\\C# project #2',
    resourceOf: (file: string) =>
      path.win32.normalize(file).replace(/#/g, escapedHash),
  },
  {
    name: 'a POSIX root with a #',
    root: '/home/dev/C# project #2',
    resourceOf: (file: string) => file.replace(/#/g, escapedHash),
  },
]

const target = (index: GeneratedIndex, file: string) =>
  generatedTarget(index, 'ssr', [file])

interface FakeModule {
  resource: string
  buildInfo: Record<string, unknown>
  identifier: () => string
}

function compilationWith(resource: string, builtFrom: string) {
  const module: FakeModule = {
    resource,
    buildInfo: { [GENERATED_FIELD]: contentDigest(builtFrom) },
    identifier: () => resource,
  }
  const rebuilt: Array<FakeModule> = []
  const compilation = {
    compiler: { isChild: () => false },
    modules: new Set([module]),
    rebuildModule: (m: FakeModule, done: (error?: Error | null) => void) => {
      rebuilt.push(m)
      done()
    },
  }
  return {
    compilation: compilation as unknown as Rspack.Compilation,
    module,
    rebuilt,
  }
}

describe.each(shapes)('with $name', ({ root, resourceOf }) => {
  const resolverPath = virtualPath(root, VIRTUAL_MODULES.serverFnResolver)
  const manifestPath = virtualPath(root, VIRTUAL_MODULES.startManifest)

  test('a server-fn resolver built from an older content is built again', async () => {
    const index = new GeneratedIndex()
    const { compilation, module, rebuilt } = compilationWith(
      resourceOf(resolverPath),
      'RESOLVER_OLD',
    )
    const resolver = serverFnResolverRebuild(
      { path: () => resolverPath, update: () => 'RESOLVER_NEW' },
      (file) => target(index, file),
    )
    const content = resolver.pending(compilation)
    expect(content).toBe('RESOLVER_NEW')
    await resolver.rebuild(compilation, content!)
    expect(rebuilt).toEqual([module])
  })

  test('a server-fn resolver built from the current content is not built again', () => {
    const index = new GeneratedIndex()
    const { compilation } = compilationWith(
      resourceOf(resolverPath),
      'RESOLVER_NEW',
    )
    const resolver = serverFnResolverRebuild(
      { path: () => resolverPath, update: () => 'RESOLVER_NEW' },
      (file) => target(index, file),
    )
    expect(resolver.pending(compilation)).toBe(null)
  })

  test('a Start manifest built from an older content is built again', async () => {
    const index = new GeneratedIndex()
    const { compilation, module, rebuilt } = compilationWith(
      resourceOf(manifestPath),
      'MANIFEST_OLD',
    )
    expect(
      await buildGenerated(
        compilation,
        target(index, manifestPath),
        'MANIFEST_NEW',
      ),
    ).toBe(true)
    expect(rebuilt).toEqual([module])
  })
})
