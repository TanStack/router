/**
 * A server function resolver that cannot settle (`resolver-repeat-app.ts`),
 * with the compiler's self-checks off as in users' builds: a build fails and
 * a dev server warns, naming the differing function's provider once.
 */
// The switch is read when the compiler loads: project `integration-alone`.
import { describe, expect, test, vi } from 'vitest'
import {
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { buildStart } from '../../build-start'
import { rejection } from '../../importProtection/start-apps'
import { rsbuildRscLinks } from '../../start-plugins'
import { rscAppFiles, startRsbuildRscApp } from '../rsc-warning-app'
import {
  resolverRepeatFiles,
  resolverRepeatRspack,
} from './resolver-repeat-app'

vi.hoisted(() => {
  process.env.TSR_COMPILER_VERIFY = '0'
})

describe('Rsbuild with RSC, a server function resolver that goes back to an earlier content, self-checks off', () => {
  test("a production build fails, naming the differing function's provider", async () => {
    const failed = await rejection(
      buildStart({
        bundler: 'rsbuild',
        files: {
          ...rscAppFiles,
          ...resolverRepeatFiles,
          'src/entry.ts': `export {}\n`,
          'tsconfig.json': JSON.stringify({
            compilerOptions: { jsx: 'react-jsx' },
          }),
        },
        entry: 'src/entry.ts',
        symlinks: rsbuildRscLinks(),
        rsbuildConfig: { tools: { rspack: resolverRepeatRspack } } as never,
        start: { rsc: { enabled: true } } as never,
      }),
    )
    expectDiagnostic(failed.diagnostics, {
      severity: 'error',
      file: 'src/fn1.ts',
      times: 1,
      root: failed.root,
    })
  })

  test("a dev server warns, naming the differing function's provider, and its compile does not fail", async () => {
    const server = await startRsbuildRscApp(resolverRepeatFiles, {
      tools: { rspack: resolverRepeatRspack },
    })
    await fetch(new URL('/', server.url))
    expectDiagnostic(server.diagnostics, {
      severity: 'warning',
      file: 'src/fn1.ts',
      root: server.root,
    })
    expect(
      findDiagnostics(server.diagnostics, { severity: 'error' }).map(
        ({ text }) => text,
      ),
    ).toEqual([])
  })
})
