/**
 * Copies the packages' type tests and tsconfigs into `tests/`, so that
 * `pnpm deploy` takes them into the installed copy. The `paths` in the
 * tsconfigs point at `src`, which is not copied, so there the package names in
 * the tests resolve to the installed packages. Tests of things a package does
 * not export are named `*.internal.test-d.*` and stay out.
 *
 * What the tsconfigs share with each other maps packages to the internal
 * declarations in `dist-ts`, and their `references` build those. They are not
 * published, so the copies extend the root tsconfig and have no references.
 */
import { cpSync, globSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const root = '../../'

const readJson = (file) => JSON.parse(readFileSync(root + file, 'utf8'))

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
  const configFile = `packages/${name}/tsconfig.json`
  const { references, ...config } = readJson(configFile)
  config.extends = '../../tsconfig.json'
  writeFileSync(`tests/${configFile}`, JSON.stringify(config))
}

const tsconfig = readJson('tsconfig.json')
tsconfig.compilerOptions.skipLibCheck = false
tsconfig.compilerOptions.types = ['node']
writeFileSync('tests/tsconfig.json', JSON.stringify(tsconfig))
