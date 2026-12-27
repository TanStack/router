/**
 * Runs the packages' type tests, and checks their published declarations, with
 * one `typescriptXY` of package.json: `node check.mjs XY [--entry-points]`.
 */
import { execFile } from 'node:child_process'
import {
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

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
// brings in the router, the server and the plugins of its framework. With
// `--entry-points`, which only the latest one gets because it is slow, it also
// checks every entry point on its own: next to others, a declaration that one
// of them forgets to import can come from another.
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

const [version, entryPointsFlag] = process.argv.slice(2)
if (entryPointsFlag) {
  programs.push(...entryPoints)
}

/** Builds programs in one compiler process, and reports their errors. */
async function build(args) {
  const { code, signal, stdout, stderr } = await promisify(execFile)(
    process.execPath,
    [
      `node_modules/typescript${version}/lib/tsc.js`,
      ...['--build', '--force', '--pretty', 'false'],
      ...args,
    ],
    { maxBuffer: Infinity },
  ).catch((failure) => failure)
  // An error's further lines are indented
  const allErrors = [...new Set(stdout.trim().split(/\n(?=\S)/))]
  const errors = allErrors.filter((error) => !thirdPartyError.test(error))
  // A compiler that crashed has no exit code, or writes to stderr
  const passed =
    code === undefined ||
    (code !== null && stderr === '' && stdout !== '' && errors.length === 0)
  if (!passed) {
    console.log(errors.join('\n') || `exit code ${code}, ${signal}`, stderr)
    process.exitCode = 1
  }
}

// A CI agent has three cores, and enough memory for three programs at once if
// each of them has a single checker.
const concurrency = 3
if (version >= 70) {
  await build([
    ...['--builders', `${concurrency}`, '--checkers', '1'],
    ...programs,
  ])
} else {
  // Older versions build one program at a time, on one core
  const buildRemaining = async () => {
    while (programs.length > 0) {
      await build([programs.pop()])
    }
  }
  await Promise.all(Array.from({ length: concurrency }, buildRemaining))
}
