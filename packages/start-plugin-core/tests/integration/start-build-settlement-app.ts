/**
 * The app and helpers of the `vite build --watch` settlement rows: a page app
 * whose client calls a server fn of a fixed id, a plugin that can fail the
 * client's `generateBundle` or `writeBundle`, and what the server serves at a
 * moment.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { expect } from 'vitest'
import { callByIdPrelude, inAppRequest } from '../build-harness'
import { buildStart } from '../build-start'
import {
  pageEntries,
  rootDocument,
  routerFile,
  startPageEntries,
} from './start-compose-app'
import type { Plugin } from 'vite'
import type { WatchStep } from '../build-harness'

export const fns = (
  marker: string,
) => `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => '${marker}')
`
export const clientOnly = (marker: string) =>
  `export const label = '${marker}'\n`

export const app = {
  ...startPageEntries,
  ...pageEntries,
  'src/router.ts': routerFile,
  'src/routes/__root.tsx': rootDocument(),
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_HOME</p> })
`,
  'src/client-entry.ts': `export { getRouter } from './router'
export { label } from './client-only'
export { greet } from './fns'
`,
  'src/client-only.ts': clientOnly('MARK_FIRST'),
  'src/fns.ts': fns('MARK_GREET'),
}
export const entry = { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' }
export const unresolvedImport = {
  'src/client-entry.ts': `export { getRouter } from './router'
import './not-yet-created'
`,
}
export const scripts = (served: Served) => {
  const js = Object.keys(served.named).filter((file) => file.endsWith('.js'))
  return {
    count: js.length,
    missing: js.filter((file) => served.named[file] === null),
  }
}
export const start = {
  serverFns: {
    generateFunctionId: ({ functionName }: { functionName: string }) =>
      functionName.startsWith('greet') ? 'greet_fixed' : undefined,
  },
}

export const callGreet = `${callByIdPrelude}try {
  return await callById('greet_fixed')
} catch (error) {
  return String(error?.message ?? error)
}`

export interface Served {
  status: number
  rendered: boolean
  named: Record<string, string | null>
  call: string
}

export function watchedBuilds() {
  const state = {
    clientDir: '',
    serverEntry: '',
    activeAt: 0,
    serverBuilds: 0,
    clientFailures: 0,
    clientRenders: 0,
    clientWrites: 0,
    fail: null as null | 'generateBundle' | 'writeBundle',
  }
  const active = () => {
    state.activeAt = Date.now()
  }
  const plugin: Plugin = {
    name: 'test:watched-builds',
    buildStart() {
      active()
      if (this.environment.name === 'ssr') {
        state.serverBuilds++
      }
    },
    buildEnd(error) {
      active()
      if (this.environment.name === 'client' && error) {
        state.clientFailures++
      }
    },
    renderStart() {
      active()
      if (this.environment.name === 'client') {
        state.clientRenders++
      }
    },
    generateBundle() {
      active()
      if (
        this.environment.name === 'client' &&
        state.fail === 'generateBundle'
      ) {
        state.clientFailures++
        throw new Error('test: generateBundle fails')
      }
    },
    writeBundle(options, bundle) {
      active()
      if (this.environment.name === 'client') {
        state.clientWrites++
        state.clientDir = options.dir!
        if (state.fail === 'writeBundle') {
          state.clientFailures++
          throw new Error('test: writeBundle fails')
        }
        return
      }
      const entries = Object.values(bundle).filter(
        (output) =>
          output.type === 'chunk' &&
          output.isEntry &&
          output.facadeModuleId?.endsWith('harness/server-entry.ts'),
      )
      if (entries.length === 1) {
        state.serverEntry = path.join(options.dir!, entries[0]!.fileName)
      }
    },
    closeBundle: active,
  }
  const served = async (): Promise<Served> => {
    const { stdout } = await runNodeProgram(
      `const result = await (async () => {
${inAppRequest(
  state.serverEntry,
  `const entry = globalThis.__tssBuildHarnessEntry
const response = await entry.startServerEntry.fetch(new Request('http://localhost/'))
const html = await response.text()
const call = await (async () => {
${callGreet}
})()
return { status: response.status, html, call }`,
)}
})()
process.stdout.write(JSON.stringify(result))`,
    )
    const { status, html, call } = JSON.parse(stdout) as {
      status: number
      html: string
      call: string
    }
    // A dev entry's `/@id/…` has no extension.
    const named: Record<string, string | null> = {}
    for (const [, , file] of html.matchAll(
      /(?:<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|\bimport\(\s*)(["'])\/([^"'\s]+)\1/g,
    )) {
      const onDisk = path.join(state.clientDir, file!)
      named[file!] =
        existsSync(onDisk) && !file!.startsWith('@')
          ? readFileSync(onDisk, 'utf8')
          : null
    }
    return { status, rendered: html.includes(PAGE_TEXT), named, call }
  }
  const servedAfterFailure = async (
    failures: number,
    serverBuilds: number,
  ): Promise<{ served: Served; serverBuilds: number }> => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const start = Date.now()
    while (
      state.clientFailures <= failures &&
      state.clientRenders === state.clientWrites
    ) {
      if (Date.now() > start + 30_000) {
        throw new Error('test: the client build did not fail')
      }
      await sleep(50)
    }
    while (Date.now() - state.activeAt < quietMs) {
      await sleep(100)
    }
    return {
      served: await served(),
      serverBuilds: state.serverBuilds - serverBuilds,
    }
  }
  return { state, plugin, served, servedAfterFailure }
}

const PAGE_TEXT = 'MARK_HOME'
const quietMs = 2_000

export async function failedRebuild(
  edit: Record<string, string>,
  fail: null | 'generateBundle' | 'writeBundle',
  options: {
    start?: Record<string, unknown>
    viteConfig?: Record<string, unknown>
    fix?: Record<string, string | null>
  } = {},
) {
  const builds = watchedBuilds()
  let first!: Served
  let during!: { served: Served; serverBuilds: number }
  let failures = 0
  let serverBuilds = 0
  const steps: Array<WatchStep> = [
    {
      edits: edit,
      when: async () => {
        first = await builds.served()
        const files = Object.values(first.named)
        if (
          first.status !== 200 ||
          !first.rendered ||
          files.length === 0 ||
          files.includes(null) ||
          first.call !== 'MARK_GREET'
        ) {
          throw new Error(
            `test: the first build does not serve the page: ${JSON.stringify({ ...first, named: Object.keys(first.named) })}`,
          )
        }
        builds.state.fail = fail
        failures = builds.state.clientFailures
        serverBuilds = builds.state.serverBuilds
      },
    },
    {
      edits: {
        'src/client-entry.ts': app['src/client-entry.ts'],
        'src/client-only.ts': clientOnly('MARK_FIXED'),
        ...options.fix,
      },
      when: async () => {
        during = await builds.servedAfterFailure(failures, serverBuilds)
        builds.state.fail = null
      },
      rebuilds: ['ssr'],
    },
  ]
  const build = await buildStart({
    bundler: 'vite',
    files: app,
    entry,
    start: { ...start, ...options.start },
    viteConfig: { ...options.viteConfig, plugins: [builds.plugin] },
    watchEdits: steps,
  })
  const after = await builds.served()
  return { first, during, after, build }
}

export const bytesOf = (served: Served) => Object.values(served.named)

export function expectRecovered(
  after: Served,
  build: Awaited<ReturnType<typeof buildStart>>,
) {
  const emitted = new Map(build.client.chunks.map((c) => [c.fileName, c.code]))
  const js = Object.keys(after.named).filter((file) => file.endsWith('.js'))
  expect(js.length).toBeGreaterThan(0)
  expect(
    Object.fromEntries(js.map((file) => [file, after.named[file]])),
  ).toEqual(
    Object.fromEntries(js.map((file) => [file, emitted.get(file) ?? null])),
  )
  expect(bytesOf(after).some((code) => code?.includes('MARK_FIXED'))).toBe(true)
  expect([after.status, after.rendered, after.call]).toEqual([
    200,
    true,
    'MARK_GREET',
  ])
}
