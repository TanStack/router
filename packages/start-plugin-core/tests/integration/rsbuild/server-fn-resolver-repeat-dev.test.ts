// A server function resolver that cannot settle, self-checks on (test runs): the dev compile fails, naming the provider once.
import { describe, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startRsbuildRscApp } from '../rsc-warning-app'
import {
  resolverRepeatFiles,
  resolverRepeatRspack,
} from './resolver-repeat-app'

describe('Rsbuild dev with RSC, a server function resolver that goes back to an earlier content', () => {
  test("the compile fails, naming the differing function's provider", async () => {
    const server = await startRsbuildRscApp(resolverRepeatFiles, {
      tools: { rspack: resolverRepeatRspack },
    })
    await fetch(new URL('/', server.url))
    expectDiagnostic(server.diagnostics, {
      severity: 'error',
      file: 'src/fn1.ts',
      times: 1,
      root: server.root,
    })
  })
})
