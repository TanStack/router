/**
 * Copies the packages' type tests and tsconfigs into `tests/`, so that
 * `pnpm deploy` takes them into the installed copy. The `paths` in the
 * tsconfigs point at `src`, which is not copied, so there the package names in
 * the tests resolve to the installed packages. Tests of things a package does
 * not export are named `*.internal.test-d.*` and stay out.
 */
import { cpSync, globSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const root = '../../'

rmSync('tests', { recursive: true, force: true })

for (const file of globSync(
  [
    'packages/*/{tests,src/tests}/**/*.test-d.{ts,tsx}',
    // An app with file-based routes
    'packages/router-generator/tests/generator/nested/**/*.{ts,tsx}',
  ],
  { cwd: root, exclude: ['**/*.gen.ts', '**/*.internal.test-d.*'] },
)) {
  cpSync(root + file, `tests/${file}`)
  const [, name] = file.split(/[\\/]/)
  const tsconfig = `packages/${name}/tsconfig.json`
  cpSync(root + tsconfig, `tests/${tsconfig}`)
}

const tsconfig = JSON.parse(readFileSync(`${root}tsconfig.json`, 'utf8'))
tsconfig.compilerOptions.skipLibCheck = false
tsconfig.compilerOptions.types = ['node']
writeFileSync('tests/tsconfig.json', JSON.stringify(tsconfig))
