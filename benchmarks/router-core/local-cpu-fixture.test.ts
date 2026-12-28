import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkFixture } from '../local-cpu-fixture.ts'
import type { TestContext } from 'node:test'
import type { Lock } from '../local-cpu-deps.ts'

const manager = `---
lockfileVersion: '9.0'
importers:
  .:
    packageManagerDependencies:
      pnpm: {specifier: 12.18.0, version: 12.18.0}
packages:
  pnpm@12.18.0:
    resolution: {integrity: sha512-${Buffer.alloc(64).toString('base64')}}
snapshots:
  pnpm@12.18.0: {}
---
`
const pkg = {
  resolution: { integrity: `sha1-${Buffer.alloc(20).toString('base64')}` },
}
const version = '1.0.0(peer@2.0.0)'
const plugin = `@scope/plugin@${version}`
const binary = '@scope/linux@1.0.0'

function fixture(t: TestContext, name = '@scope/plugin') {
  const project = fs.mkdtempSync(join(tmpdir(), 'fixture-lock-'))
  t.after(() => fs.rmSync(project, { recursive: true, force: true }))
  const dir = join(project, 'fixture')
  fs.mkdirSync(dir)
  const manifest = {
    packageManager: 'pnpm@12.18.0',
    devDependencies: { [name]: '1.0.0' },
  }
  const pin = { specifier: '1.0.0', version }
  const lock: Lock = {
    lockfileVersion: '9.0',
    importers: {
      '.': { devDependencies: { [name]: pin } },
    },
    packages: { '@scope/plugin@1.0.0': pkg, 'peer@2.0.0': pkg, [binary]: pkg },
    snapshots: {
      [plugin]: {
        dependencies: { peer: '2.0.0' },
        optionalDependencies: { '@scope/linux': '1.0.0' },
      },
      'peer@2.0.0': {},
      [binary]: {},
    },
  }
  fs.writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ packageManager: manifest.packageManager }),
  )
  fs.writeFileSync(
    join(project, 'pnpm-lock.yaml'),
    manager +
      JSON.stringify({
        ...lock,
        importers: { '.': {} },
        packages: { ...lock.packages, 'other@3.0.0': pkg },
        snapshots: { ...lock.snapshots, 'other@3.0.0': {} },
      }),
  )
  function write(header = manager) {
    fs.writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest))
    fs.writeFileSync(join(dir, 'pnpm-lock.yaml'), header + JSON.stringify(lock))
  }
  function check(header?: string) {
    write(header)
    return checkFixture(project, dir)
  }
  return { project, dir, manifest, pin, lock, check, write }
}

test('compares a standalone fixture with read-only access and no fixture install', (t) => {
  const { project, dir, write } = fixture(t)
  write()
  const output = execFileSync(
    process.execPath,
    [
      '--permission',
      '--allow-fs-read=*',
      join(import.meta.dirname, '../local-cpu-fixture.ts'),
      dir,
    ],
    {
      cwd: project,
      encoding: 'utf8',
    },
  )
  assert.match(output, /3 packages and 3 snapshots/)
  assert.match(output, /Installed files and binaries were not verified/)
})

test('rejects stale or floating direct pins', (t) => {
  const { manifest, pin, check } = fixture(t)
  manifest.devDependencies['@scope/plugin'] = '1.0.1'
  assert.throws(check, /devDependencies.*@scope\/plugin/)
  manifest.devDependencies['@scope/plugin'] = '^1.0.0'
  pin.specifier = '^1.0.0'
  assert.throws(check, /unpinned.*@scope\/plugin/)
})

test('checks only the effective pnpm pin when dependency groups overlap', (t) => {
  const { manifest, pin, lock, check } = fixture(t)
  Object.assign(manifest, {
    dependencies: { '@scope/plugin': '1.0.0', peer: '1.0.0' },
    optionalDependencies: { peer: '2.0.0' },
  })
  manifest.devDependencies['@scope/plugin'] = '0.9.0'
  const peer = { specifier: '2.0.0', version: '2.0.0' }
  lock.importers['.'] = {
    dependencies: { '@scope/plugin': pin },
    optionalDependencies: { peer },
  }
  assert.deepEqual(check(), { packages: 3, snapshots: 3 })
  peer.specifier = '1.0.0'
  assert.throws(check, /stale optionalDependencies.*peer/)
  peer.specifier = '2.0.0'
  lock.importers['.'].devDependencies = { '@scope/plugin': pin }
  assert.throws(check, /Duplicate devDependencies.*plugin/)
})

test('matches an exact npm alias to its canonical peer-qualified snapshot', (t) => {
  const { manifest, pin, check } = fixture(t, 'alias')
  manifest.devDependencies.alias = 'npm:@scope/plugin@1.0.0'
  pin.specifier = manifest.devDependencies.alias
  pin.version = plugin
  assert.deepEqual(check(), { packages: 3, snapshots: 3 })
  pin.version = 'peer@2.0.0'
  assert.throws(check, /Mismatched.*alias/)
})

test('rejects orphaned entries even when the project also has them', (t) => {
  const { lock, check } = fixture(t)
  lock.snapshots['other@3.0.0'] = {}
  assert.throws(check, /Unreachable.*other@3.0.0/)
})

test('requires the manager document, including its package metadata', (t) => {
  const { check } = fixture(t)
  assert.throws(() => check(''), /manager and workspace/)
  assert.throws(
    () => check(manager.replace('sha512-', 'sha512-B')),
    /manager document/,
  )
})

test('does not substitute a snapshot with different peers at the same version', (t) => {
  const { check, lock, pin } = fixture(t)
  pin.version = '1.0.0(peer@3.0.0)'
  lock.snapshots[`@scope/plugin@${pin.version}`] = lock.snapshots[plugin]!
  delete lock.snapshots[plugin]
  assert.throws(check, /snapshot.*plugin@1.0.0\(peer@3.0.0\)/)
})

test('checks the complete snapshot and all platform edges', (t) => {
  const { check, lock } = fixture(t)
  const snapshot = lock.snapshots[plugin]!
  lock.snapshots[plugin] = { dependencies: { peer: '2.0.0' } }
  assert.throws(check, /snapshot.*plugin@1.0.0\(peer@2.0.0\)/)
  lock.snapshots[plugin] = snapshot
  delete lock.snapshots[binary]
  assert.throws(check, /snapshot.*linux@1.0.0/)
})

test('rejects missing, malformed and mismatched resolution integrity', (t) => {
  const { check, lock } = fixture(t)
  delete lock.packages[binary]
  assert.throws(check, /integrity.*linux@1.0.0/)
  lock.packages[binary] = { resolution: { integrity: 'sha1-not-a-digest' } }
  assert.throws(check, /integrity.*linux@1.0.0/)
  lock.packages[binary] = {
    resolution: { integrity: `sha1-${Buffer.alloc(20, 1).toString('base64')}` },
  }
  assert.throws(check, /incompatible project package.*linux@1.0.0/)
})
