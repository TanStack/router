/**
 * Type-checks every program with every supported TypeScript version, and every
 * published entry point on its own with the latest one. The versions are the
 * `typescriptXY` dependencies in package.json.
 */
import { spawn } from 'node:child_process'
import {
  globSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'

// pnpm also links every package here, where TypeScript finds packages that the
// importing package does not list as a dependency. Other package managers, and
// strict pnpm installs, do not, so an undeclared dependency has to be an error.
// Known exception: the declarations of Start's plugins load compiler types that
// need `@types/babel__core` and `@types/babel__generator`. The plugins' options
// do not use them, so Start does not depend on them, and package.json has them.
rmSync('node_modules/.pnpm/node_modules', { recursive: true, force: true })

const { devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
const compilers = Object.keys(devDependencies).filter((name) =>
  /^typescript\d+$/.test(name),
)
const programs = readdirSync('.')
  .map((file) => /^tsconfig\.(.+)\.json$/.exec(file)?.[1])
  .filter((program) => program !== undefined)

const queue = compilers.flatMap((compiler) =>
  programs.map((program) => ({
    compiler,
    config: `tsconfig.${program}.json`,
    label: program,
  })),
)

/** The declaration files in a package's `exports`, for all conditions. */
function declarationFiles(exports) {
  if (typeof exports !== 'object' || exports === null) {
    return []
  }
  return Object.entries(exports).flatMap(([condition, value]) =>
    condition === 'types' ? [value] : declarationFiles(value),
  )
}

// One program per entry point. In a program with several, a declaration that
// one of them forgets to import can come from another. The CommonJS
// declarations are copies of these, so they are left out. So is
// `@tanstack/eslint-plugin-start`: `pnpm deploy` cannot install it here, since
// it has `typescript` as a peer dependency and this project has several.
const latestCompiler = compilers.toSorted().at(-1)
const packageDirectories = globSync(
  'node_modules/.pnpm/@tanstack+*/node_modules/@tanstack/*',
  { withFileTypes: true },
).filter((entry) => entry.isDirectory())
const entryPoints = new Map()
for (const { parentPath, name } of packageDirectories) {
  const directory = path.join(parentPath, name)
  const packageJson = JSON.parse(
    readFileSync(path.join(directory, 'package.json'), 'utf8'),
  )
  if (packageJson.repository?.url?.includes('TanStack/router')) {
    for (const file of declarationFiles(packageJson.exports)) {
      if (!file.endsWith('.d.cts')) {
        entryPoints.set(
          path.posix.join(packageJson.name, file),
          path.resolve(directory, file),
        )
      }
    }
  }
}
if (entryPoints.size === 0) {
  throw new Error('No published entry points found')
}
for (const [label, file] of entryPoints) {
  const config = `tsconfig.entry-point-${label.replaceAll('/', '-')}.json`
  writeFileSync(
    config,
    JSON.stringify({
      extends: './tsconfig.json',
      compilerOptions: { skipLibCheck: false },
      files: [file],
    }),
  )
  queue.push({ compiler: latestCompiler, config, label })
}

let failed = false

/**
 * Drops the errors in other libraries' declarations. The programs without
 * `skipLibCheck` are there to find errors in ours, and `unplugin`, for one,
 * refers to bundlers that are not installed.
 */
function withoutThirdPartyErrors(output) {
  let keep = true
  return output
    .split('\n')
    .filter((line) => {
      if (/^\S/.test(line)) {
        const file = /^(.+?)\(\d+,\d+\): error /.exec(line)?.[1]
        const installed = file?.split('node_modules/').slice(1).at(-1)
        keep = installed === undefined || installed.startsWith('@tanstack/')
      }
      return keep
    })
    .join('\n')
    .trim()
}

function check({ compiler, config, label }) {
  const directory = path.resolve('node_modules', compiler)
  const { version } = JSON.parse(
    readFileSync(path.join(directory, 'package.json'), 'utf8'),
  )
  return new Promise((resolve, reject) => {
    const start = performance.now()
    const tsc = spawn(process.execPath, [
      path.join(directory, 'lib/tsc.js'),
      '-p',
      config,
      '--pretty',
      'false',
    ])
    let output = ''
    tsc.stdout.on('data', (chunk) => (output += chunk))
    tsc.stderr.on('data', (chunk) => (output += chunk))
    tsc.on('error', reject)
    tsc.on('close', (code) => {
      const seconds = ((performance.now() - start) / 1000).toFixed(1)
      const errors = withoutThirdPartyErrors(output)
      // `code` is null when a signal ended the compiler: its output is incomplete
      const passed =
        code === 0 || (code !== null && output !== '' && errors === '')
      console.log(
        `${passed ? 'pass' : 'FAIL'}  TypeScript ${version}  ${label}  ${seconds}s`,
      )
      if (!passed) {
        failed = true
        console.log(errors || output)
      }
      resolve()
    })
  })
}

async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    await check(job)
  }
}

await Promise.all(
  Array.from({ length: Math.min(4, availableParallelism()) }, worker),
)
process.exit(failed ? 1 : 0)
