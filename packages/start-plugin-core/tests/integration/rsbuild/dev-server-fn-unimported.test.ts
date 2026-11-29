// Rsbuild dev: a server function file whose last import is removed leaves the
// registry and the server compilation, as on main.
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { rsbuildEntries } from '../route-css-cases'
import { documentRoot } from '../importProtection/hosts'

const fns = `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_GREET')
`
const withFn = `import { createFileRoute } from '@tanstack/react-router'
import { greet } from '../fns'
export const Route = createFileRoute('/')({
  loader: () => greet(),
  component: () => <p>MARK_INDEX</p>,
})
`
const withoutFn = `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => <p>MARK_INDEX</p>,
})
`
const app = {
  ...rsbuildEntries,
  'src/routes/__root.tsx': documentRoot,
  'src/fns.ts': fns,
  'src/routes/index.tsx': withFn,
}

describe('rsbuild dev: a server function file nothing imports any more', () => {
  test('the route drops its import, then the file is deleted: the server compiles', async () => {
    const server = await startRsbuildStartDevServer({ files: app })
    await server.settle()
    await server.edit({ 'src/routes/index.tsx': withoutFn })
    expect(server.errors).toEqual([])
    await server.edit({ 'src/fns.ts': null }, { accept: () => true })
    // The next compile builds again every module the watcher saw change
    await server.edit({ 'src/routes/index.tsx': `${withoutFn}// again\n` })
    expect(server.rebuilt.filter((file) => file.includes('fns'))).toEqual([])
    expect(server.errors).toEqual([])
  })

  test('the route drops its import, then the file gets a syntax error: the server compiles', async () => {
    const server = await startRsbuildStartDevServer({ files: app })
    await server.settle()
    await server.edit({ 'src/routes/index.tsx': withoutFn })
    await server.edit(
      { 'src/fns.ts': `export const broken = (\n` },
      { accept: () => true },
    )
    // The next compile builds again every module the watcher saw change
    await server.edit({ 'src/routes/index.tsx': `${withoutFn}// again\n` })
    expect(server.rebuilt.filter((file) => file.includes('fns'))).toEqual([])
    expect(server.errors).toEqual([])
  })
})

describe('rsbuild dev: a server function file nothing imports any more is no module', () => {
  test('the route drops its import: a later save of the file compiles nothing of it', async () => {
    const server = await startRsbuildStartDevServer({ files: app })
    await server.settle()
    await server.edit({ 'src/routes/index.tsx': withoutFn })
    await server.edit({
      'src/fns.ts': fns.replace('MARK_GREET', 'MARK_GREET_2'),
      'src/routes/index.tsx': `${withoutFn}// again\n`,
    })
    expect(server.rebuilt.filter((file) => file.includes('fns'))).toEqual([])
    expect(server.errors).toEqual([])
  })

  test('the route drops its import, then imports the file again: the server compiles it', async () => {
    const server = await startRsbuildStartDevServer({ files: app })
    await server.settle()
    await server.edit({ 'src/routes/index.tsx': withoutFn })
    await server.edit({ 'src/routes/index.tsx': withFn })
    expect(
      server.rebuilt.filter((file) => file.includes('fns')).length,
    ).toBeGreaterThan(0)
    expect(server.errors).toEqual([])
  })
})

describe('rsbuild dev: a server function file that is still imported', () => {
  test('with the import kept, a syntax error in the file is reported', async () => {
    const server = await startRsbuildStartDevServer({ files: app })
    await server.settle()
    const since = server.diagnostics.length
    await server.edit({ 'src/fns.ts': `export const broken = (\n` })
    expectDiagnostic(server.diagnostics.slice(since), {
      severity: 'error',
      file: 'src/fns.ts',
      root: server.root,
    })
  })
})
