// A denied import the client keeps only part of is judged like one kept whole, in dev (SPEC J6.4).
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { violationRecorder } from '../../importProtection/start-apps'
import {
  runInClient,
  runViteClient,
  startBrowserRsbuildStartDevServer,
  startBrowserStartDevServer,
} from './client-pages'
import {
  expectedImporters,
  loadSplitChunk,
  mockedLeaks,
  partialPruneApp,
  partialPruneProtection,
  readLeaks,
} from './partial-prune-cases'
import { importersIn } from './hosts'

const compileTimeout = 60_000

async function devRun(
  host: 'vite' | 'rsbuild',
  behavior: 'mock' | 'error',
  script: string,
) {
  const recorder = violationRecorder({ ...partialPruneProtection, behavior })
  const start = { importProtection: recorder.importProtection }
  if (host === 'vite') {
    const server = await startBrowserStartDevServer({
      files: partialPruneApp,
      start,
    })
    const run = await runViteClient(server, '/src/entry.ts', script).then(
      ({ result }) => ({ result }),
      (error: unknown) => ({ error: String(error) }),
    )
    await server.idle()
    return {
      run,
      reported: importersIn({ root: server.root, ...recorder }, 'client'),
    }
  }
  const server = await startBrowserRsbuildStartDevServer({
    compileTimeout,
    files: partialPruneApp,
    start,
  })
  const { result: run } = await captureDiagnostics(() =>
    runInClient(server, script).catch((error: unknown) => ({
      error: String(error),
    })),
  )
  return {
    run,
    reported: importersIn({ root: server.root, ...recorder }, 'client'),
  }
}

describe.each(['vite', 'rsbuild'] as const)('%s dev', (host) => {
  test('mock mode: each partly kept import gets the mock, and its importer is reported', async () => {
    expect(
      await devRun(
        host,
        'mock',
        `${describeValuePrelude}${loadSplitChunk}${readLeaks}`,
      ),
    ).toEqual({ run: { result: mockedLeaks }, reported: expectedImporters })
  })

  // Vite never compiles the split chunk: the failed route tree never requests it.
  test('error mode: the client fails, and the importer of each partly kept import is reported', async () => {
    const { run, reported } = await devRun(host, 'error', 'return null')
    expect({ failed: 'error' in run, reported }).toEqual({
      failed: true,
      reported:
        host === 'vite'
          ? expectedImporters.filter((file) => !file.includes('split-chunk'))
          : expectedImporters,
    })
  })
})
