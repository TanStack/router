/**
 * Runs the packages' type tests, and checks their published declarations, with
 * every `typescriptXY` in package.json.
 */
import { spawnSync } from 'node:child_process'
import {
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

// pnpm also links every package here, where TypeScript finds packages that the
// importing package does not list as a dependency. Other package managers, and
// strict pnpm installs, do not, so an undeclared dependency has to be an error.
// Known exception: the declarations of Start's plugins load compiler types that
// need `@types/babel__core` and `@types/babel__generator`. The plugins' options
// do not use them, so Start does not depend on them, and package.json has them.
rmSync('node_modules/.pnpm/node_modules', { recursive: true, force: true })

/** Writes a program that contains the given declaration files. */
function program(directory, files) {
  mkdirSync(directory, { recursive: true })
  writeFileSync(
    path.join(directory, 'tsconfig.json'),
    JSON.stringify({
      extends: path.resolve('tests/tsconfig.json'),
      files,
    }),
  )
  return directory
}

// Every version checks the type tests, and each Start package as a whole, which
// brings in the router, the server and the plugins of its framework. The latest
// one also checks every entry point on its own: next to others, a declaration
// that one of them forgets to import can come from another.
const programs = globSync('tests/packages/*')
const entryPoints = []
const packages = globSync(
  // pnpm has `@file+` in the directory names of packages from the workspace
  'node_modules/.pnpm/@tanstack+*@file+*/node_modules/@tanstack/*',
  { withFileTypes: true },
).filter((entry) => entry.isDirectory()) // its dependencies are links next to it
for (const entry of packages) {
  const directory = path.resolve(entry.parentPath, entry.name)
  const { name, exports = {} } = readJson(path.join(directory, 'package.json'))
  const files = Array.from(
    JSON.stringify(exports).matchAll(/"types":"([^"]+\.d\.ts)"/g),
    ([, file]) => path.join(directory, file),
  )
  if (name.endsWith('-start')) {
    programs.push(program(`programs/${name}`, files))
  }
  for (const [index, file] of files.entries()) {
    entryPoints.push(program(`programs/${name}/${index}`, [file]))
  }
}
if (entryPoints.length === 0) {
  throw new Error('No published entry points found')
}

// Errors in other libraries' declarations: `unplugin`, for one, refers to
// bundlers that are not installed.
const thirdPartyError = /^\S*node_modules\/(?!\.pnpm\/|@tanstack\/)/

// One at a time, and one program at a time: all at once needs about 20 GB of
// memory, and a CI agent has about 8.
const compilers = globSync('node_modules/typescript[0-9]*').sort()
for (const compiler of compilers) {
  const { version } = readJson(path.join(compiler, 'package.json'))
  const args = [
    path.join(compiler, 'lib/tsc.js'),
    ...['--build', '--force', '--pretty', 'false'],
    ...(parseInt(version) >= 7 ? ['--builders', '1'] : []), // older ones always do
    ...programs,
    ...(compiler === compilers.at(-1) ? entryPoints : []),
  ]
  const { status, signal, stdout, stderr } = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    maxBuffer: Infinity,
  })
  // An error's further lines are indented
  const allErrors = [...new Set(stdout.trim().split(/\n(?=\S)/))]
  const errors = allErrors.filter((error) => !thirdPartyError.test(error))
  // A compiler that crashed has no exit code, or writes to stderr
  const passed =
    status === 0 ||
    (status !== null && stderr === '' && stdout !== '' && errors.length === 0)
  console.log(`${passed ? 'pass' : 'FAIL'}  TypeScript ${version}`)
  if (!passed) {
    console.log(errors.join('\n') || `exit code ${status}, ${signal}`, stderr)
    process.exitCode = 1
  }
}
