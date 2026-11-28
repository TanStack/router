import path from 'node:path'
import { describe, expect } from 'vitest'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { Generator } from '../src'
import { configOf, fileRoute, read, rootRoute } from './app'
import { test } from './test'

/** Runs a generator that writes the route tree and no route file on the app at `root`. */
const generate = (root: string) =>
  captureDiagnostics(() =>
    new Generator({
      config: configOf(root, { disableLogging: false }),
      root,
      writeRouteFiles: false,
    }).run(),
  )

describe('generator that does not write route files', () => {
  test('leaves a route file whose route path is out of date as it is and warns', async ({
    createApp,
  }) => {
    const moved = fileRoute('/moved-from', "{ component: () => 'moved' }")
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/moved.tsx': moved,
    })

    const { diagnostics } = await generate(root)

    expect(await read(root, 'src/routes/moved.tsx')).toBe(moved)
    // The route tree has the route by the location of its file.
    const routeTree = await read(root, 'src/routeTree.gen.ts')
    expect(routeTree).toContain(`'/moved'`)
    expect(routeTree).not.toContain('moved-from')
    expectDiagnostic(diagnostics, {
      severity: 'warning',
      file: path.join(root, 'src/routes/moved.tsx'),
      root,
    })
  })

  test('leaves an empty route file empty and out of the route tree, and warns', async ({
    createApp,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/empty.tsx': '',
    })

    const { diagnostics } = await generate(root)

    expect(await read(root, 'src/routes/empty.tsx')).toBe('')
    expect(await read(root, 'src/routeTree.gen.ts')).not.toContain('empty')
    expectDiagnostic(diagnostics, {
      severity: 'warning',
      file: path.join(root, 'src/routes/empty.tsx'),
      root,
    })
  })

  test('fails for an empty root route file, which it cannot fill', async ({
    createApp,
  }) => {
    const root = await createApp({ 'src/routes/__root.tsx': '' })

    await expect(generate(root)).rejects.toThrow(
      // (the generator names route files with forward slashes on every system)
      path.join(root, 'src/routes/__root.tsx').replaceAll('\\', '/'),
    )
    expect(await read(root, 'src/routes/__root.tsx')).toBe('')
  })
})
