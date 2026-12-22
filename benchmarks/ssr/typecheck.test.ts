import { execFileSync } from 'node:child_process'
import { globSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

it('selects only the owning SSR typecheck for a changed benchmark', () => {
  const graph = execFileSync(
    'pnpm',
    [
      '--silent',
      'run',
      'test:pr',
      '--files=benchmarks/ssr/scenarios/assets/react/speed.assets-linked-css-control.bench.ts',
      '--graph=stdout',
    ],
    {
      cwd: resolve(import.meta.dirname, '../..'),
      env: { ...process.env, NX_DAEMON: 'false', NX_NO_CLOUD: 'true' },
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    },
  )
  const tasks = Object.keys(JSON.parse(graph).tasks.tasks)
  expect(tasks.filter((task) => task.endsWith(':test:types:ssr'))).toEqual([
    '@benchmarks/ssr-assets-react:test:types:ssr',
  ])
}, 60_000)

it('includes every SSR benchmark in the TypeScript project for its app', () => {
  const files = globSync(['*/*.bench.ts', 'scenarios/*/*/*.bench.ts'], {
    cwd: import.meta.dirname,
  })
  expect(files.length).toBeGreaterThan(0)
  for (const app of new Set(files.map(dirname))) {
    const root = resolve(import.meta.dirname, app)
    const path = resolve(root, 'tsconfig.json')
    const { config, error } = ts.readConfigFile(path, ts.sys.readFile)
    expect(error, path).toBeUndefined()
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root)
    expect(parsed.errors, path).toEqual([])
    for (const file of files.filter((file) => dirname(file) === app)) {
      expect(parsed.fileNames, path).toContain(
        resolve(import.meta.dirname, file),
      )
    }
  }
})
