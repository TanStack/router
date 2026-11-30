import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { findSelfImportProblems, generate } from './internal-types-config.mjs'

test('the generated tsconfig files are up to date', async () => {
  const stale = []
  for (const [file, content] of await generate()) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    if (current !== content) {
      stale.push(file)
    }
  }
  assert.deepEqual(
    stale,
    [],
    'Run `node scripts/internal-types-config.mjs` to regenerate them',
  )
})

test('no package resolves its own specifiers outside its source', () => {
  assert.deepEqual(findSelfImportProblems(), [])
})

const fixture = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler' },
  }),
  'packages/tsconfig.base.json': JSON.stringify({
    extends: ['../tsconfig.json', './tsconfig.paths.json'],
  }),
  'packages/core/package.json': JSON.stringify({
    name: '@x/core',
    exports: {
      '.': {
        browser: { types: './dist/esm/browser.d.ts' },
        import: { types: './dist/esm/index.d.ts' },
        require: { types: './dist/cjs/index.d.cts' },
      },
      './server-entry': { import: { types: './dist/entry/esm/server.d.ts' } },
      './package.json': './package.json',
    },
  }),
  'packages/core/tsconfig.json': JSON.stringify({
    extends: '../tsconfig.base.json',
    compilerOptions: {
      paths: {
        '@x/core/self': ['./src/index.ts'],
        '@x/binding': ['./stale.d.ts'],
      },
    },
    include: ['src'],
  }),
  'packages/core/src/index.ts': "import '@x/core/self'\nexport {}",
  'packages/core/src/browser.ts': "import '@x/core/server-entry'\nexport {}",
  'packages/core/src/entry/server.ts': 'export {}',
  'packages/binding/package.json': JSON.stringify({
    name: '@x/binding',
    dependencies: { '@x/core': 'workspace:*', react: '^19' },
    exports: { '.': { import: { types: './dist/esm/index.d.ts' } } },
  }),
  'packages/binding/tsconfig.json': JSON.stringify({
    extends: '../tsconfig.base.json',
    include: ['src'],
  }),
  'packages/binding/tsconfig.build.json': JSON.stringify({
    extends: './tsconfig.json',
  }),
  'packages/binding/src/index.tsx': 'export {}',
  'e2e/app/tsconfig.json': JSON.stringify({
    extends: '../../packages/tsconfig.paths.json',
    compilerOptions: {
      paths: { '~/*': ['./src/*'], '@x/core': ['./stale.d.ts'] },
    },
  }),
  'e2e/app/node_modules/dep/tsconfig.json': JSON.stringify({
    extends: '../../../../packages/tsconfig.paths.json',
    compilerOptions: { paths: { '~/*': ['./src/*'] } },
  }),
  'e2e/plain/tsconfig.json': JSON.stringify({
    compilerOptions: { paths: { '~/*': ['./src/*'] } },
  }),
  'benchmarks/scenario/tsconfig.json': JSON.stringify({
    extends: ['../../tsconfig.json', '../../packages/tsconfig.paths.json'],
  }),
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'internal-types-'))
  for (const [file, content] of Object.entries(fixture)) {
    const full = path.join(root, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
  }
  return root
}

function parse(files, root, file) {
  const text = files.get(path.join(root, file))
  assert.ok(text, `${file} is generated`)
  return ts.parseConfigFileTextToJson(file, text).config
}

test('maps each entry point to dist-ts and lists workspace references', async (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = await generate(root)

  // Resolved with the `import` condition, as TypeScript does; the second
  // build's `<outDir>/esm` prefix carries over; `./package.json` is skipped.
  assert.deepEqual(parse(files, root, 'packages/tsconfig.paths.json'), {
    compilerOptions: {
      paths: {
        '@x/binding': ['./binding/dist-ts/index'],
        '@x/core': ['./core/dist-ts/index'],
        '@x/core/server-entry': ['./core/dist-ts/entry/server'],
      },
    },
  })

  const internal = parse(files, root, 'packages/binding/tsconfig.internal.json')
  assert.equal(internal.extends, './tsconfig.build.json')
  assert.equal(internal.compilerOptions.stripInternal, false)
  assert.equal(internal.compilerOptions.outDir, './dist-ts')
  assert.deepEqual(internal.references, [
    { path: '../core/tsconfig.internal.json' },
  ])
  const coreInternal = parse(
    files,
    root,
    'packages/core/tsconfig.internal.json',
  )
  assert.equal(coreInternal.extends, './tsconfig.json')
  assert.equal(coreInternal.references, undefined)
  assert.deepEqual(parse(files, root, 'packages/binding/tsconfig.json'), {
    extends: '../tsconfig.base.json',
    include: ['src'],
    references: [{ path: '../core/tsconfig.internal.json' }],
  })

  // Own entries stay, the map's entries for other packages are rewritten
  // relative to the file, and the package's own entries are left out.
  assert.deepEqual(
    parse(files, root, 'packages/core/tsconfig.json').compilerOptions.paths,
    {
      '@x/core/self': ['./src/index.ts'],
      '@x/binding': ['../binding/dist-ts/index'],
    },
  )
})

test('writes the map into an opted-in tsconfig outside packages that has its own paths', async (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = await generate(root)

  // Its own entries stay, and the map's entries replace any stale copy.
  assert.deepEqual(parse(files, root, 'e2e/app/tsconfig.json'), {
    extends: '../../packages/tsconfig.paths.json',
    compilerOptions: {
      paths: {
        '~/*': ['./src/*'],
        '@x/binding': ['../../packages/binding/dist-ts/index'],
        '@x/core': ['../../packages/core/dist-ts/index'],
        '@x/core/server-entry': ['../../packages/core/dist-ts/entry/server'],
      },
    },
  })
  // Not opted in, without own paths, or inside node_modules: left alone.
  for (const file of [
    'e2e/plain/tsconfig.json',
    'benchmarks/scenario/tsconfig.json',
    'e2e/app/node_modules/dep/tsconfig.json',
  ]) {
    assert.equal(files.has(path.join(root, file)), false, file)
  }
})

test('reports a self-import that does not resolve to source', async (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const [file, content] of await generate(root)) {
    fs.writeFileSync(file, content)
  }
  assert.deepEqual(findSelfImportProblems(root), [
    "./packages/core/src/browser.ts imports '@x/core/server-entry', which ./packages/core/tsconfig.json resolves to nothing instead of the package's source",
    "./packages/core/src/browser.ts imports '@x/core/server-entry', which ./packages/core/tsconfig.internal.json resolves to nothing instead of the package's source",
  ])
})
