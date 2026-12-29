import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import type { TestContext } from 'node:test'

const script = join(import.meta.dirname, 'verify-links.ts')

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'verify-links-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))

  function write(file: string, content: string) {
    const path = join(cwd, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }

  function run(...files: Array<string>) {
    return spawnSync(process.execPath, [script, ...files], {
      cwd,
      encoding: 'utf8',
    })
  }

  return { write, run }
}

test('resolves framework examples from TanStack Start and TanStack Router guides', (t) => {
  const { write, run } = fixture(t)
  write('examples/react/start-next-migration/package.json', '{}')
  write('examples/solid/basic/package.json', '{}')
  write(
    'docs/start/framework/react/guide/production-checklist.md',
    '[Migration](../examples/start-next-migration#setup)',
  )
  write(
    'docs/router/framework/solid/guide/index.md',
    '[Basic](../examples/basic)',
  )

  const result = run()
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test('checks only requested docs but reports missing examples and pages by default', (t) => {
  const { write, run } = fixture(t)
  write('docs/intro.md', '[Guide](./guide)')
  write('docs/guide.md', '[Intro](./intro.md#overview)')
  write(
    'docs/start/framework/react/guide/broken.md',
    '[Example](../examples/missing)\n[Page](./missing-page)',
  )

  const selected = run('--', './docs/intro.md', 'docs/guide.md')
  assert.equal(selected.status, 0, selected.stdout + selected.stderr)
  assert.match(selected.stdout, /Found 2 markdown files/)

  const all = run()
  assert.equal(all.status, 1)
  assert.match(all.stdout, /examples[/\\]react[/\\]missing/)
  assert.match(all.stdout, /missing-page\.md/)

  const broken = run('docs/start/framework/react/guide/broken.md')
  assert.equal(broken.status, 1)
  assert.match(broken.stdout, /Found 2 broken links/)
})

test('rejects empty and invalid selections even alongside a valid doc', (t) => {
  const { write, run } = fixture(t)
  assert.equal(run().status, 1)

  write('docs/intro.md', 'Intro')
  write('README.md', 'Outside docs')

  assert.equal(run('--').status, 1)
  const missing = run('docs/typo.md')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /docs\/typo\.md/)
  const outside = run('docs/intro.md', 'README.md')
  assert.equal(outside.status, 1)
  assert.match(outside.stderr, /README\.md/)
})
