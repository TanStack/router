/**
 * A module whose newest answer fails, on Start's Vite dev server: the server
 * keeps what its last good answer left, and a failed split chunk leaves its
 * server fns as they are.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { callServerFn, startRequestFiles } from '../dev-server'
import {
  runViteClient,
  startBrowserStartDevServer,
} from './importProtection/client-pages'
import type { ImportProtectionOptions } from '../importProtection/public-types'

const name = (file: string) => path.basename(file.split('?')[0]!)

function protection(
  behavior: 'mock' | 'error',
  allow: (info: { importer: string; specifier: string }) => boolean,
) {
  const reports: Array<string> = []
  const importProtection: ImportProtectionOptions = {
    behavior,
    onViolation: (info) => {
      reports.push(`${name(info.importer)} -> ${info.specifier}`)
    },
    allowImport: (info) => allow(info),
  }
  return { importProtection, reports }
}

describe('Vite dev: a failed answer', () => {
  test("a failed split chunk: its route's server fn stays referenced by the client", async () => {
    const { importProtection } = protection('error', () => false)
    const server = await startBrowserStartDevServer({
      start: { importProtection },
      files: {
        ...startRequestFiles,
        'src/secret.server.ts': `export const secret = 'MARK_SECRET'\n`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { secret } from '../secret.server'
export const loadData = createServerFn().handler(() => 'MARK_DATA')
export const Route = createFileRoute('/')({
  loader: () => loadData(),
  component: () => <p>{secret}</p>,
})
`,
        'src/entry.ts': `import { Route, loadData } from './routes/index'
export const preload = async () => {
  try {
    await (Route.options.component as { preload?: () => Promise<unknown> }).preload?.()
    return 'loaded'
  } catch {
    return 'failed'
  }
}
export { loadData }
`,
      },
    })
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      'return [await entry.preload(), entry.loadData.url]',
    )
    // A lazy component's preload answers a failed chunk with a reload: the page
    // cannot tell.
    if (
      findDiagnostics(server.diagnostics, { severity: 'error' }).length === 0
    ) {
      throw new Error('test: the component chunk did not fail')
    }
    const [, url] = result as [string, string]
    expect(await callServerFn(server, url)).toBe('MARK_DATA')
    await server.idle()
    expectNoDiagnostic(server.diagnostics, {
      severity: 'warning',
      file: 'src/routes/index.tsx',
      root: server.root,
    })
  })
})
