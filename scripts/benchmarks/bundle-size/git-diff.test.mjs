import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import {
  DIFF_CONFIG,
  DIFF_FLAGS,
  describeHunk,
  matchesFileSpec,
  parseDiff,
  parseFileSpecs,
  revertHunk,
} from './git-diff.mjs'

test('variant tools isolate a multi-commit layer from its immediate PR parent', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-stack-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const env = process.env
  process.env = {
    ...env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_COUNT: '0',
    PATH: root + path.delimiter + env.PATH,
  }
  t.after(() => {
    process.env = env
  })
  const scripts = path.join(root, 'scripts/benchmarks/bundle-size')
  fs.cpSync(import.meta.dirname, scripts, { recursive: true })
  const { collectVariantChanges } = await import(
    pathToFileURL(path.join(scripts, 'variants.mjs')).href
  )
  const pkg = path.join(root, 'packages/react-router')
  fs.mkdirSync(path.join(pkg, 'src'), { recursive: true })
  fs.writeFileSync(
    path.join(pkg, 'package.json'),
    '{"name":"@tanstack/react-router"}',
  )
  const source = path.join(pkg, 'src/a.ts')
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
      { cwd: root, encoding: 'utf8' },
    ).trim()
  function commit(value) {
    fs.writeFileSync(source, value)
    git('add', 'packages')
    git('commit', '--no-gpg-sign', '-qm', 'change')
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q', '--template=', '-b', 'main')
  git('remote', 'add', 'origin', 'git@github.com:TanStack/router.git')
  const main = commit('main\n')
  git('update-ref', 'refs/remotes/origin/main', main)
  git('switch', '-qc', 'bottom')
  const bottom = commit('bottom\n')
  git('switch', '-qc', 'middle')
  const parent = commit('middle\n')
  git('switch', '-qc', 'top')
  commit('temporary\n')
  const head = commit('bottom\n')
  fs.appendFileSync(source, 'unstaged\n')
  // Creating top from origin/middle can leave it tracking its parent.
  git('update-ref', 'refs/remotes/origin/middle', parent)
  git('branch', '--set-upstream-to=origin/middle', 'top')

  const repo = { full_name: 'TanStack/router' }
  const pr = {
    number: 3,
    state: 'open',
    head: { repo, ref: 'top', sha: head },
    base: { repo, ref: 'middle', sha: parent },
  }
  const gh = path.join(root, 'gh')
  fs.writeFileSync(
    gh,
    `#!/bin/sh
echo "$@" >> calls
case "$*" in
  *head=TanStack%3Apublished\\&*) cat published ;;
  *) cat pulls ;;
esac
`,
    { mode: 0o755 },
  )
  const pulls = (...items) =>
    fs.writeFileSync(path.join(root, 'pulls'), JSON.stringify(items))
  const logs = []
  const resolve = (ref) => {
    logs.length = 0
    return collectVariantChanges({
      ref,
      scenarios: [{ packageName: '@tanstack/react-router' }],
      log: (line) => logs.push(line),
    })
  }
  pulls(pr)
  const cli = spawnSync(
    process.execPath,
    [
      path.join(scripts, 'hunks.mjs'),
      '--scenario=react-router.minimal',
      '--group=missing=not-a-file',
    ],
    { cwd: root, encoding: 'utf8' },
  )
  assert.match(cli.stderr, new RegExp(parent))
  assert.match(cli.stderr, /selects no changed hunks/)
  const result = resolve()
  assert.equal(result.base, parent)
  assert.equal(result.changes[0].baseContent, 'middle\n')
  assert.equal(result.changes[0].currentContent, 'bottom\nunstaged\n')
  assert.match(logs[0], /middle/)
  assert.match(logs[0], new RegExp(parent))

  git(
    'update-ref',
    'refs/heads/other',
    git('commit-tree', 'main^{tree}', '-p', bottom, '-m', 'other'),
  )
  assert.equal(resolve('other').base, bottom)
  const calls = () =>
    fs.readFileSync(path.join(root, 'calls'), 'utf8').trim().split('\n')
  assert.equal(calls().length, 2)
  assert.match(calls()[0], /head=TanStack%3Atop&/)

  git('config', 'remote.origin.push', ':')
  assert.equal(resolve().base, parent)
  const published = { ...pr, head: { ...pr.head, ref: 'published' } }
  pulls()
  const alias = path.join(root, 'published')
  fs.writeFileSync(alias, JSON.stringify([published]))
  for (const refspec of [
    'refs/heads/top:refs/heads/published',
    'refs/heads/top:published',
    'top:published',
  ]) {
    git('config', 'remote.origin.push', refspec)
    assert.equal(resolve().base, parent)
  }
  git('tag', 'release', bottom)
  git('config', 'remote.origin.push', '+top:release')
  assert.throws(() => resolve(), /release.*--base/)
  assert.equal(resolve('middle').base, parent)
  git('config', 'remote.origin.push', 'top:refs/heads/release')
  assert.equal(resolve().base, main)
  git('config', '--unset', 'remote.origin.push')

  git('update-ref', 'refs/remotes/origin/published', head)
  git('branch', '--set-upstream-to=origin/published', 'top')
  assert.equal(resolve().base, parent)
  fs.writeFileSync(
    alias,
    JSON.stringify([
      { ...published, head: { ...published.head, sha: parent } },
    ]),
  )
  assert.throws(() => resolve(), /--base/)
  git('branch', '--unset-upstream')
  assert.equal(resolve().base, main)
  pulls({ ...pr, base: { repo, ref: 'main', sha: main } })
  assert.equal(resolve().base, main)
  pulls(pr, { ...pr, number: 4 })
  assert.throws(() => resolve(), /--base/)
  pulls({ ...pr, head: { ...pr.head, repo: { full_name: 'fork/router' } } })
  assert.throws(() => resolve(), /--base/)
  pulls({ ...pr, head: { ...pr.head, sha: git('rev-parse', 'other') } })
  assert.throws(() => resolve(), /--base/)
  for (const sha of [git('rev-parse', 'other'), '0'.repeat(40), '--help']) {
    pulls({ ...pr, base: { ...pr.base, sha } })
    assert.throws(() => resolve(), /--base/)
  }
  pulls(pr)
  git('config', 'branch.top.remote', 'origin')
  git('config', 'branch.top.merge', 'refs/pull/42/head')
  assert.equal(resolve().base, main)
  assert.match(logs[0], /--base/)
  git('config', '--unset', 'branch.top.merge')
  git('remote', 'add', 'fork', 'https://github.com/fork/router.git')
  git('config', 'branch.top.pushRemote', 'fork')
  assert.equal(resolve().base, main)
  assert.match(logs[0], /--base/)
  git('config', '--unset', 'branch.top.pushRemote')
  git('config', 'branch.top.remote', 'https://github.com/fork/router.git')
  assert.equal(resolve().base, main)
  assert.match(logs[0], /--base/)
  git('config', '--unset', 'branch.top.remote')
  fs.writeFileSync(gh, '#!/bin/sh\nexit 1\n')
  assert.equal(resolve().base, main)
  assert.match(logs[0], /gh.*--base/)
  git('config', 'remote.origin.push', 'top:published')
  assert.throws(() => resolve(), /published.*--base/)
  git('config', '--unset', 'remote.origin.push')
  git('switch', '-q', '--detach')
  assert.equal(resolve().base, main)
  assert.match(logs[0], /detached.*--base/)
})

const base = 'a\nb\nc\nd\ne\n'
const current = 'a\nB\nc\ne\nf\n'
// Output of `git diff --no-index -U0` for the two contents above.
const diff = `diff --git a/src/file.ts b/src/file.ts
index 9405325339..799363e9f0 100644
--- a/src/file.ts
+++ b/src/file.ts
@@ -2 +2 @@ a
-b
+B
@@ -4 +3,0 @@ c
-d
@@ -5,0 +5 @@ e
+f
diff --git a/src/new.ts b/src/new.ts
new file mode 100644
index 0000000000..1111111111
--- /dev/null
+++ b/src/new.ts
@@ -0,0 +1,2 @@
+x
+y
diff --git a/src/old.ts b/src/old.ts
deleted file mode 100644
index 1111111111..0000000000
--- a/src/old.ts
+++ /dev/null
@@ -1 +0,0 @@
-z
`

test('parses modified, added, and deleted files with added line numbers', () => {
  const files = parseDiff(diff)
  assert.deepEqual(
    files.map((file) => [file.file, file.status, file.hunks.length]),
    [
      ['src/file.ts', 'modified', 3],
      ['src/new.ts', 'added', 1],
      ['src/old.ts', 'deleted', 1],
    ],
  )
  const [modified, added] = files
  assert.deepEqual(
    modified.hunks.map((hunk) => hunk.addedLines),
    [[2], [], [5]],
  )
  assert.deepEqual(added.hunks[0].addedLines, [1, 2])
  // The removal of base line 4 sits before new line 4.
  assert.deepEqual(modified.hunks[1].span, [4, 4])
  assert.deepEqual(modified.hunks[1].removedLines, [4])
})

test('reverting any single hunk restores only that change', () => {
  const [{ hunks }] = parseDiff(diff)
  assert.equal(revertHunk(current, hunks[0]), 'a\nb\nc\ne\nf\n')
  assert.equal(revertHunk(current, hunks[1]), 'a\nB\nc\nd\ne\nf\n')
  assert.equal(revertHunk(current, hunks[2]), 'a\nB\nc\ne\n')
  const all = [...hunks]
    .reverse()
    .reduce((content, hunk) => revertHunk(content, hunk), current)
  assert.equal(all, base)
})

test('describes hunks by added lines, skipping leading comments', () => {
  const [{ hunks }] = parseDiff(diff)
  assert.equal(describeHunk(hunks[0], current), '2 B')
  assert.equal(describeHunk(hunks[1], current), '4 (removes base lines 4)')
  assert.equal(
    describeHunk(
      { ...hunks[0], addedLines: [1, 2] },
      '// note\nconst value = 1\n',
    ),
    '1-2 const value = 1',
  )
})

test('treats empty lines inside hunks as context (diff.suppressBlankEmpty)', () => {
  const before = 'a\n\nb\nc\n'
  const after = 'a\n\nb\nC\n'
  const parsed = parseDiff(`diff --git a/x.ts b/x.ts
--- a/x.ts
+++ b/x.ts
@@ -1,4 +1,4 @@
 a

 b
-c
+C
`)
  const [{ hunks }] = parsed
  assert.deepEqual(hunks[0].addedLines, [4])
  assert.deepEqual(hunks[0].span, [4, 4])
  assert.equal(revertHunk(after, hunks[0]), before)
})

test('parses real git output under prefix and blank-line config overrides', (t) => {
  const workDir = path.join(
    import.meta.dirname,
    '../../../benchmarks/bundle-size/.work',
  )
  fs.mkdirSync(workDir, { recursive: true })
  const dir = fs.mkdtempSync(path.join(workDir, 'test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const before = 'one\n\ntwo\nthree\n'
  const after = 'one\n\ntwo\nTHREE\nfour\n'
  fs.writeFileSync(path.join(dir, 'old.ts'), before)
  fs.writeFileSync(path.join(dir, 'new.ts'), after)
  const result = spawnSync(
    'git',
    [
      '-c',
      'diff.mnemonicPrefix=true',
      '-c',
      'diff.noprefix=true',
      '-c',
      'diff.suppressBlankEmpty=true',
      ...DIFF_CONFIG,
      'diff',
      '--no-index',
      ...DIFF_FLAGS.filter((flag) => flag !== '--no-relative'),
      '-U3',
      'old.ts',
      'new.ts',
    ],
    { cwd: dir, encoding: 'utf8' },
  )
  assert.equal(result.status, 1, result.stderr)
  const [change] = parseDiff(result.stdout)
  assert.equal(change.file, 'new.ts')
  assert.deepEqual(change.hunks[0].addedLines, [4, 5])
  assert.equal(revertHunk(after, change.hunks[0]), before)
})

test('parses real git paths with spaces and non-ASCII characters', (t) => {
  const workDir = path.join(
    import.meta.dirname,
    '../../../benchmarks/bundle-size/.work',
  )
  fs.mkdirSync(workDir, { recursive: true })
  const dir = fs.mkdtempSync(path.join(workDir, 'test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, 'old café.ts'), 'a\n')
  fs.writeFileSync(path.join(dir, 'new café.ts'), 'b\n')
  const result = spawnSync(
    'git',
    [
      '-c',
      'core.quotePath=true',
      ...DIFF_CONFIG,
      'diff',
      '--no-index',
      ...DIFF_FLAGS.filter((flag) => flag !== '--no-relative'),
      'old café.ts',
      'new café.ts',
    ],
    { cwd: dir, encoding: 'utf8' },
  )
  assert.equal(result.status, 1, result.stderr)
  assert.deepEqual(
    parseDiff(result.stdout).map((change) => change.file),
    ['new café.ts'],
  )
})

test('parses file specs with optional line ranges and matches hunk spans', () => {
  const specs = parseFileSpecs(
    'packages/a/src/**, packages/b/x.ts:10-20,c.ts:7',
  )
  assert.deepEqual(specs, [
    { glob: 'packages/a/src/**' },
    { glob: 'packages/b/x.ts', from: 10, to: 20 },
    { glob: 'c.ts', from: 7, to: 7 },
  ])
  assert.equal(matchesFileSpec(specs[0], 'packages/a/src/deep/y.ts'), true)
  assert.equal(matchesFileSpec(specs[1], 'packages/b/x.ts', 18, 30), true)
  assert.equal(matchesFileSpec(specs[1], 'packages/b/x.ts', 21, 30), false)
  assert.equal(matchesFileSpec(specs[1], 'packages/b/x.ts'), false)
  assert.equal(matchesFileSpec(specs[2], 'c.ts', 7), true)
  assert.throws(() => parseFileSpecs('x.ts:9-3'), /Invalid line range/)
})
