/**
 * Controls of the one diagnostic channel (diagnostic-channel.ts; SPEC §5.7,
 * G5): it merges every channel a compiler or a tool may report on
 * (console, the process streams, Vite's logger, a bundler compilation), in
 * order, and "nothing reported" reads them all: a warning on any one
 * channel fails it, while info output does not.
 */
import { describe, expect, test, vi } from 'vitest'
import {
  captureDiagnostics,
  captureFilePrinted,
  capturePrinted,
  captureServerPrinted,
  expectNoProblems,
  openDiagnosticChannel,
  problems,
} from '../src/diagnostic-channel'
import { expectDiagnostic, findDiagnostics } from '../src/diagnostics'
import { asBuildCommand, setNodeEnv } from '../src/build-harness'
import type { DiagnosticChannel } from '../src/diagnostic-channel'

describe('diagnostic channel', () => {
  test('merges console, process streams, Vite logger and compilation reports in order, with their source', async () => {
    const { diagnostics } = await captureDiagnostics((channel) => {
      console.warn('console warning in src/a.ts')
      process.stderr.write('stderr warning\n')
      process.stdout.write('stdout line\n')
      const logger = channel.viteLogger()
      logger.info('vite info')
      logger.warn('vite warning')
      logger.error('vite error', {
        error: Object.assign(new Error('transform failed'), {
          id: '/app/src/b.ts',
          loc: { file: '/app/src/b.ts', line: 3, column: 4 },
        }),
      })
      channel.reportCompilation({
        errors: [{ message: 'Module not found', moduleName: './src/c.ts' }],
        warnings: [{ message: 'a compilation warning' }],
      })
      console.info('done')
    })
    expect(
      diagnostics.map(({ source, severity }) => `${source} ${severity}`),
    ).toEqual([
      'console warning',
      'stderr warning',
      'stdout info',
      'vite info',
      'vite warning',
      'vite error',
      'bundler error',
      'bundler warning',
      'console info',
    ])
    // The logger's error object gives its structured location, 1-based
    expectDiagnostic(diagnostics, {
      severity: 'error',
      file: 'src/b.ts',
      root: '/app',
      position: { line: 3, column: 5 },
    })
    expectDiagnostic(diagnostics, { severity: 'error', file: 'src/c.ts' })
  })

  test('since() gives what a step reported; a stopped capture puts the console and streams back', () => {
    const original = { warn: console.warn, stderr: process.stderr.write }
    const channel = openDiagnosticChannel()
    const stop = capturePrinted(channel)
    console.warn('before')
    const mark = channel.mark()
    console.warn('during')
    stop()
    expect(console.warn).toBe(original.warn)
    expect(process.stderr.write).toBe(original.stderr)
    expect(channel.since(mark).map(({ text }) => text)).toEqual(['during'])
  })

  test('a capture inside another passes its output on; a test’s own spy keeps its calls', async () => {
    const warn = vi.spyOn(console, 'warn')
    const outer = openDiagnosticChannel()
    const stop = capturePrinted(outer)
    const inner = await captureDiagnostics(() => {
      console.warn('both')
    })
    stop()
    expect(console.warn).toBe(warn)
    expect(inner.diagnostics.map(({ text }) => text)).toEqual(['both'])
    expect(outer.diagnostics.map(({ text }) => text)).toEqual(['both'])
    expect(warn).toHaveBeenCalledWith('both')
    warn.mockRestore()
  })

  test('stopping one capture leaves the others; a second stop changes nothing', () => {
    const [a, b, c] = [0, 1, 2].map(() => openDiagnosticChannel())
    const stopA = capturePrinted(a!)
    const stopB = capturePrinted(b!)
    console.warn('a and b')
    stopA()
    console.warn('b')
    const stopC = capturePrinted(c!)
    stopA()
    console.warn('b and c')
    stopB()
    stopC()
    const texts = (channel: DiagnosticChannel) =>
      channel.diagnostics.map(({ text }) => text)
    expect([texts(a!), texts(b!), texts(c!)]).toEqual([
      ['a and b'],
      ['a and b', 'b', 'b and c'],
      ['b and c'],
    ])
  })

  test('a concurrent file’s capture reads what no other capture is open for; its dev servers do not capture', () => {
    const stopFile = captureFilePrinted()
    const server = openDiagnosticChannel()
    captureServerPrinted(server)()
    const build = openDiagnosticChannel()
    const stopBuild = capturePrinted(build)
    console.warn('the build')
    stopBuild()
    console.warn('a test')
    expect(server.diagnostics).toEqual([])
    expect(build.diagnostics.map(({ text }) => text)).toEqual(['the build'])
    expect(stopFile().map(({ text }) => text)).toEqual(['a test'])
  })

  // "Nothing reported" reads every channel. A check that read only
  // Vite's logger (the old dev harness `logs`) or only the compilation
  // (the old Rsbuild `diagnostics`) misses a compiler warning through
  // the console or the streams.
  test.each([
    ['console.warn', () => console.warn('[plugin] could not split')],
    ['console.error', () => console.error('[plugin] failed')],
    ['stderr', () => process.stderr.write('[plugin] warning\n')],
    [
      'Vite logger',
      (channel: ReturnType<typeof openDiagnosticChannel>) =>
        channel.viteLogger().warn('[plugin] warning'),
    ],
    [
      'compilation',
      (channel: ReturnType<typeof openDiagnosticChannel>) =>
        channel.reportCompilation({ warnings: [{ message: 'warning' }] }),
    ],
  ] as const)(
    'expectNoProblems fails on a warning reported through %s',
    async (_, report) => {
      const { diagnostics } = await captureDiagnostics((channel) => {
        report(channel)
      })
      expect(problems(diagnostics)).toHaveLength(1)
      expect(() => expectNoProblems(diagnostics)).toThrow(
        /expected no warning or error on any channel/,
      )
    },
  )

  test('expectNoProblems passes on info output only (no warning is not no output)', async () => {
    const { diagnostics } = await captureDiagnostics((channel) => {
      console.log('generated the route tree')
      console.info('built in 12 ms')
      process.stdout.write('progress\n')
      channel.viteLogger().info('page reload src/a.ts')
    })
    expect(diagnostics).toHaveLength(4)
    expectNoProblems(diagnostics)
  })

  // Diagnostic severity (SPEC G5, §5.7): where SPEC says "warn", an
  // info or log line on any channel is no warning. The merged matchers keep
  // the floor by default; an expectation asks for `info` to read one.
  test('an info line does not meet an expectation that does not ask for info (severity floor)', async () => {
    const report = 'src/routes/a.tsx: the export Route is missing'
    const said = async (print: (channel: DiagnosticChannel) => void) =>
      (await captureDiagnostics(print)).diagnostics
    const contract = { file: 'src/routes/a.tsx' }
    for (const info of [
      await said(() => console.log(report)),
      await said(() => console.info(report)),
      await said(() => process.stdout.write(`${report}\n`)),
      await said((channel) => channel.viteLogger().info(report)),
    ]) {
      expect(info).toHaveLength(1)
      expect(findDiagnostics(info, contract)).toEqual([])
      expect(() => expectDiagnostic(info, contract)).toThrow(
        /severity info, expected warning or error/,
      )
      expectDiagnostic(info, { ...contract, severity: 'info' })
    }
    for (const problem of [
      await said(() => console.warn(report)),
      await said(() => console.error(report)),
      await said(() => process.stderr.write(`${report}\n`)),
      await said((channel) => channel.viteLogger().warn(report)),
      await said((channel) =>
        channel.reportCompilation({ warnings: [{ message: report }] }),
      ),
    ]) {
      expectDiagnostic(problem, contract)
    }
    // A clause that says "warn" without allowing refusal asks for warning
    expect(
      findDiagnostics(await said(() => console.error(report)), {
        ...contract,
        severity: 'warning',
      }),
    ).toEqual([])
  })
})

// A tool's logger prints a compilation's report again (Rsbuild's "Build
// errors:" summary, its "build failed in" status line): the channel records
// the report once, from the compilation, and everything else the logger
// prints.
describe('tool logger', () => {
  const logged = (channel: DiagnosticChannel) =>
    channel.diagnostics.filter(({ source }) => source === 'rsbuild')

  test('a later message with the text of a replaced compilation report is recorded', async () => {
    const { diagnostics } = await captureDiagnostics(async (channel) => {
      const warning = 'src/page.ts:3:1 the export Route is missing'
      channel.reportCompilation({ warnings: [{ message: warning }] })
      channel.reportLogged(
        `Build warning: \n${warning}\n`,
        [],
        'warning',
        'rsbuild',
      )
      expect(logged(channel)).toEqual([])
      await new Promise((resolve) => setImmediate(resolve))
      // The next compile is clean: what the logger prints now is its own
      channel.reportCompilation({ warnings: [], errors: [] })
      channel.reportLogged(warning, [], 'warning', 'rsbuild')
      expect(logged(channel)).toHaveLength(1)
    })
    expectDiagnostic(diagnostics, {
      severity: 'warning',
      file: 'src/page.ts',
      position: { line: 3, column: 1 },
      times: 2,
    })
  })

  test('each compiler’s latest report is the one its summary repeats', async () => {
    await captureDiagnostics((channel) => {
      const client = {}
      const server = {}
      channel.reportCompilation({
        errors: [{ message: 'client error in src/a.ts' }],
        compiler: client,
      })
      channel.reportCompilation({
        errors: [{ message: 'server error in src/b.ts' }],
        compiler: server,
      })
      channel.reportLogged(
        'Build errors: \nclient error in src/a.ts\n\nserver error in src/b.ts\n',
        [],
        'error',
        'rsbuild',
      )
      expect(logged(channel)).toEqual([])
      // Only the client compiles again, clean; the summary repeats the server's
      channel.reportCompilation({ errors: [], compiler: client })
      channel.reportLogged(
        'Build error: \nserver error in src/b.ts\n',
        [],
        'error',
        'rsbuild',
      )
      expect(logged(channel)).toEqual([])
      channel.reportLogged('client error in src/a.ts', [], 'error', 'rsbuild')
      expect(logged(channel)).toHaveLength(1)
    })
  })

  test('a logger error that only starts like the status line, or one without a failed compile, is recorded', async () => {
    const { diagnostics } = await captureDiagnostics((channel) => {
      channel.reportLogged(
        'build failed in 0.12s (client)',
        [],
        'error',
        'rsbuild',
      )
      channel.reportCompilation({ errors: [{ message: 'Failed in src/a.ts' }] })
      channel.reportLogged(
        'build failed in 0.12s: src/route.ts could not load',
        [],
        'error',
        'rsbuild',
      )
    })
    expect(diagnostics.map(({ source, text }) => `${source}: ${text}`)).toEqual(
      [
        'rsbuild: build failed in 0.12s (client)',
        'bundler: Failed in src/a.ts',
        'rsbuild: build failed in 0.12s: src/route.ts could not load',
      ],
    )
  })

  test('the status line of a failed compile is no report; another error of that turn is', async () => {
    const { diagnostics } = await captureDiagnostics((channel) => {
      channel.reportCompilation({
        errors: [{ message: 'Failed to resolve ./missing in src/a.ts' }],
      })
      channel.reportLogged(
        'build failed in 0.12s (client)',
        [],
        'error',
        'rsbuild',
      )
      channel.reportLogged(
        'the dev server lost its watcher',
        [],
        'error',
        'rsbuild',
      )
    })
    expect(diagnostics.map(({ source, text }) => `${source}: ${text}`)).toEqual(
      [
        'bundler: Failed to resolve ./missing in src/a.ts',
        'rsbuild: the dev server lost its watcher',
      ],
    )
  })
})

// Vitest undoes before each test what the previous one left (`restoreMocks`,
// `unstubEnvs`), also after a timeout: a capture and a NODE_ENV a test left.
describe('what a test leaves behind', () => {
  const nodeEnv = process.env.NODE_ENV
  const left = openDiagnosticChannel()
  test('a test leaves a capture open and NODE_ENV set', () => {
    capturePrinted(left)
    setNodeEnv('left-by-a-test')
  })
  test('is undone before the next test', () => {
    expect(vi.isMockFunction(console.warn)).toBe(false)
    expect(process.env.NODE_ENV).toBe(nodeEnv)
  })
})

// A build that outlives its test (it timed out) and ends during the next
// leaves alone the NODE_ENV the next test set
describe('a build that ends after its test', () => {
  let finish!: () => void
  let build: Promise<void> | undefined
  test('starts a build and does not wait for it', () => {
    build = asBuildCommand(
      'production',
      openDiagnosticChannel(),
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
  })
  test('ends in the next test, which keeps its own NODE_ENV', async () => {
    vi.stubEnv('NODE_ENV', 'next-test')
    finish()
    await build
    expect(process.env.NODE_ENV).toBe('next-test')
  })
})
