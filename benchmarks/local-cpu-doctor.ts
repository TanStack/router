import fs from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { checkCpuInstallation, readPackage } from './local-cpu-deps.ts'
import { cpuCache } from './local-cpu-revisions.ts'
import { machineStatus } from './machine.ts'
import { main } from './with-machine.ts'

const suites = [
  'benchmarks/router-core',
  'benchmarks/client-nav',
  'benchmarks/ssr',
]
const browser = 'benchmarks/browser-nav'
const install =
  'Run `CI=1 pnpm install --frozen-lockfile` at the repository root.'

function executable(path: string) {
  if (!fs.statSync(path, { throwIfNoEntry: false })?.isFile()) {
    return false
  }
  try {
    fs.accessSync(path, fs.constants.X_OK)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EACCES') {
      return false
    }
    throw error
  }
}

function binary(name: string) {
  const file = process.env.PATH?.split(delimiter)
    .map((dir) => join(dir, name))
    .find(executable)
  if (!file) {
    throw new Error(`Missing ${name} on PATH`)
  }
  return fs.realpathSync(file)
}

function pnpmVersion() {
  const path = binary('pnpm')
  const active = /^pnpm\/(\S+)/.exec(process.env.npm_config_user_agent ?? '')
  if (active) {
    return active[1]
  }
  // Even --version can bootstrap a download through a package-manager shim.
  const root = dirname(dirname(path))
  if (fs.existsSync(join(root, 'package.json'))) {
    const pkg = readPackage(root)
    if (pkg.name === 'pnpm' || pkg.name === '@pnpm/exe') {
      return pkg.version
    }
  }
  const receipt = join(root, 'INSTALL_RECEIPT.json')
  if (fs.existsSync(receipt)) {
    return JSON.parse(fs.readFileSync(receipt, 'utf8')).source.versions.stable
  }
  throw new Error(`Cannot verify ${path} without executing it`)
}

function space(path: string) {
  while (!fs.existsSync(path)) {
    path = dirname(path)
  }
  const { bavail, bsize } = fs.statfsSync(path)
  const gib = (bavail * bsize) / 1024 ** 3
  const detail = `${gib.toFixed(1)} GiB free at ${path}`
  if (gib < 1) {
    throw new Error(detail)
  }
  return detail
}

async function doctor() {
  const root = process.cwd()
  const checks: Array<{ name: string; ok: boolean; detail: string }> = []
  async function check(
    name: string,
    inspect: () => string | Promise<string>,
    fix: string,
  ) {
    try {
      checks.push({ name, ok: true, detail: await inspect() })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      checks.push({
        name,
        ok: false,
        detail: `${message.replace(/\.$/, '')}. ${fix}`,
      })
    }
  }

  await check(
    'Node',
    () => {
      const pin = fs.readFileSync('.nvmrc', 'utf8').trim()
      if (pin !== process.versions.node) {
        throw new Error(`Expected Node ${pin}, got ${process.version}`)
      }
      return process.version
    },
    'Use the version in .nvmrc.',
  )
  await check(
    'pnpm',
    () => {
      const expected = readPackage(root).packageManager
      const actual = `pnpm@${pnpmVersion()}`
      if (expected !== actual) {
        throw new Error(`Expected ${expected}, got ${actual}`)
      }
      return actual
    },
    'Use the pinned package manager and run `pnpm benchmark:doctor`.',
  )
  let installed: Map<string, string> | undefined
  await check(
    'Installation',
    () => {
      installed = checkCpuInstallation(root, [...suites, browser])
      return 'Matching lockfiles, manifests and dependency links'
    },
    install,
  )
  for (const tool of ['git', 'tar']) {
    await check(tool, () => binary(tool), `Install ${tool} and check PATH.`)
  }
  await check(
    'Workspace binaries',
    () => {
      const missing = [
        'node_modules/.bin/nx',
        'node_modules/.bin/tsc',
        'node_modules/.bin/vite',
        ...suites.flatMap((suite) => [
          `${suite}/node_modules/.bin/vitest`,
          `${suite}/node_modules/.bin/vite`,
        ]),
      ].filter((path) => !executable(path))
      for (const path of [
        'node_modules/@typescript/native/bin/tsc',
        'node_modules/vite/bin/vite.js',
        ...suites.flatMap((suite) => [
          `${suite}/node_modules/vitest/vitest.mjs`,
          `${suite}/node_modules/vite/bin/vite.js`,
        ]),
      ]) {
        if (!fs.statSync(path, { throwIfNoEntry: false })?.isFile()) {
          missing.push(path)
        }
      }
      if (missing.length) {
        throw new Error(
          `Missing or not executable: ${missing.length} paths including ${missing.slice(0, 4).join(', ')}`,
        )
      }
      return 'Nx, tsc, Vite and Vitest'
    },
    install,
  )
  await check(
    'Chromium',
    () => {
      const playwright =
        installed &&
        [...installed].find(([, id]) => id.startsWith('playwright-core@'))?.[0]
      if (!playwright) {
        throw new Error('Cannot verify Playwright installation')
      }
      const { chromium } = createRequire(import.meta.url)(playwright)
      const path: string = chromium.executablePath()
      if (!executable(path)) {
        throw new Error(`Missing or not executable: ${path}`)
      }
      return path
    },
    'After installing dependencies, run `pnpm exec playwright install chromium` for browser-nav.',
  )
  await check('Checkout disk', () => space(root), 'Free at least 1 GiB.')
  await check('Build cache disk', () => space(cpuCache), 'Free at least 1 GiB.')
  await check(
    'Machine',
    async () => {
      const status = await machineStatus()
      const detail = `${status.state}${status.workload ? `: ${status.workload}` : ''}, ${(status.cpuBusy * 100).toFixed(1)}% CPU busy`
      if (status.state === 'running' || status.cpuBusy >= 0.5) {
        throw new Error(detail)
      }
      return detail
    },
    'Wait for an idle machine and recheck `pnpm benchmark:status`.',
  )
  return checks
}

await main(async () => {
  const { values } = parseArgs({
    options: { json: { type: 'boolean' }, help: { type: 'boolean' } },
  })
  if (values.help) {
    console.log(
      'Usage: pnpm benchmark:doctor [--json] | node benchmarks/local-cpu-doctor.ts [--json]',
    )
    return 0
  }
  const checks = await doctor()
  if (values.json) {
    console.log(JSON.stringify(checks))
  } else {
    for (const { name, ok, detail } of checks) {
      console.log(`${ok ? 'ok' : 'FAIL'} ${name}: ${detail}`)
    }
  }
  return checks.every((check) => check.ok) ? 0 : 1
})
