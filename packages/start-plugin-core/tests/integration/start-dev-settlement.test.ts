/**
 * Overlapping requests of one module on Start's Vite dev server, each held
 * where user input can hold it (a plugin's `resolveId`, an async
 * `allowImport`): each caller gets its own answer and can load what it names,
 * shared state is the newest answer's, and an overtaken answer reports and
 * replaces nothing.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { callServerFn, startDevServer, startRequestFiles } from '../dev-server'
import {
  runViteClient,
  startBrowserStartDevServer,
} from './importProtection/client-pages'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { Plugin } from 'vite'
import type {
  ImportProtectionOptions,
  ViolationInfo,
} from '../importProtection/public-types'

function holdPoint() {
  let release!: () => void
  const released = new Promise<void>((r) => (release = r))
  let armed: (() => void) | null = null
  return {
    arm: () =>
      new Promise<void>((reached) => {
        armed = reached
      }),
    async wait() {
      const reached = armed
      if (reached) {
        armed = null
        reached()
        await released
      }
    },
    release,
  }
}

function holdResolution(
  gate: ReturnType<typeof holdPoint>,
  specifier: string,
  environment: string,
): Plugin {
  return {
    name: 'test:hold-resolution',
    enforce: 'pre',
    async resolveId(source) {
      if (this.environment.name === environment && source === specifier) {
        await gate.wait()
      }
      return null
    },
  }
}

function protection(
  gate: ReturnType<typeof holdPoint> | null,
  answer: (info: { importer: string }) => boolean = () => false,
) {
  const reports: Array<string> = []
  const asked: Array<string> = []
  const name = (file: string) => path.basename(file.split('?')[0]!)
  const importProtection: ImportProtectionOptions = {
    behavior: 'mock',
    onViolation: (info: ViolationInfo) => {
      reports.push(`${name(info.importer)} -> ${info.specifier}`)
    },
    ...(gate && {
      allowImport: async (info) => {
        asked.push(`${name(info.importer)} -> ${info.specifier}`)
        await gate.wait()
        return answer(info)
      },
    }),
  }
  return { importProtection, reports, asked }
}

const marked = `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_SECRET'
`
const unmarked = `export const secret = () => 'MARK_SECRET'\n`
const readsLib = `import { secret } from './lib'
export const read = () => secret()
`
const plainForm = `export const read = () => 'MARK_PLAIN'\n`
const valueOf = `const valueOf = (secret: () => unknown) => {
  const value: unknown = secret()
  return typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
}`

describe('Vite dev: an older compile of a module answered after a newer one', () => {
  test('C6-02b: an import the newer text removed is not reported', async () => {
    const gate = holdPoint()
    const { importProtection, reports } = protection(null)
    const server = await startDevServer({
      plugins: [holdResolution(gate, './data.server', 'client')],
      start: { importProtection },
      files: {
        'src/data.server.ts': `export const value = 1\n`,
        'src/shared.ts': `export const value = 2\n`,
        'src/form.ts': `import { value } from './shared'\nexport const current = value\n`,
      },
    })
    await server.transform('/src/form.ts')
    await server.edit({
      'src/form.ts': `import { value } from './data.server'\nexport const current = value\n`,
    })
    const reached = gate.arm()
    const older = server.transform('/src/form.ts')
    await reached
    await server.edit({
      'src/form.ts': `import { value } from './shared'\nexport const latest = value\n`,
    })
    expect(await server.transform('/src/form.ts')).toContain('latest')
    gate.release()
    expect(await older).toContain('current')
    await server.idle()
    expect(reports).toEqual([])
  })

  /** A setup that gives both requests one answer throws: it shows nothing. */
  async function heldJudgement(
    between: (server: DevServer) => Promise<void>,
    newest: (server: DevServer) => string = () => '/src/form.ts',
  ): Promise<Array<string>> {
    const gate = holdPoint()
    const { importProtection, reports } = protection(gate)
    const server = await startDevServer({
      start: { importProtection },
      files: { 'src/lib.ts': marked, 'src/form.ts': plainForm },
    })
    await server.transform('/src/form.ts')
    await server.edit({ 'src/form.ts': readsLib })
    const reached = gate.arm()
    const older = server.transform('/src/form.ts')
    await reached
    await between(server)
    const newer = await server.transform(newest(server))
    if (reports.length > 0) {
      throw new Error(`test: reported before the release: ${reports}`)
    }
    gate.release()
    if ((await older) === newer) {
      throw new Error('test: the two requests got one answer')
    }
    await server.idle()
    return reports
  }

  test('the file saved with other text and back (A, B, A): the older A reports nothing', async () => {
    expect(
      await heldJudgement(async (server) => {
        await server.edit({ 'src/form.ts': plainForm })
        await server.transform('/src/form.ts')
        await server.edit({ 'src/lib.ts': unmarked })
        await server.edit({ 'src/form.ts': readsLib })
      }),
    ).toEqual([])
  })

  // Vite keys a request in flight by its URL, and a recreated file's module
  // joins the older request: the newest request uses Vite's `/@fs/` URL.
  test('the file removed and created again with the same bytes: the older compile reports nothing', async () => {
    expect(
      await heldJudgement(
        async (server) => {
          await server.edit({ 'src/form.ts': null })
          await server.edit({ 'src/lib.ts': unmarked })
          await server.edit({ 'src/form.ts': readsLib })
        },
        (server) => `/@fs${server.file('src/form.ts')}`,
      ),
    ).toEqual([])
  })

  test('a dependency-only rebuild of the same text: the older compile reports nothing', async () => {
    expect(
      await heldJudgement(async (server) => {
        await server.edit({ 'src/lib.ts': unmarked })
      }),
    ).toEqual([])
  })
})

describe('Vite dev: what an overtaken answer names loads', () => {
  test("an overtaken answer with a new denied import: its caller's edge module loads as the mock", async () => {
    const gate = holdPoint()
    const { importProtection } = protection(null)
    const server = await startDevServer({
      plugins: [holdResolution(gate, './secret.client', 'ssr')],
      start: { importProtection },
      files: {
        'src/secret.client.ts': `export const secret = () => 'MARK_SECRET'\n`,
        'src/slow.ts': `export const slow = 1\n`,
        'src/form.ts': plainForm,
      },
    })
    await server.transform('/src/form.ts', 'ssr')
    await server.edit({
      'src/form.ts': `import { secret } from './secret.client'
import { slow } from './slow'
${valueOf}
export const read = () => [valueOf(secret), slow]
`,
    })
    const reached = gate.arm()
    const older = server.import('/src/form.ts')
    await reached
    await server.edit({ 'src/form.ts': plainForm })
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
    gate.release()
    expect((await older).read()).toEqual(['mock', 1])
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
  })

  test('an overtaken importer whose import allowImport allowed loads the real export, with one callback', async () => {
    const gate = holdPoint()
    const { importProtection, asked, reports } = protection(gate, () => true)
    const server = await startDevServer({
      start: { importProtection },
      files: {
        'src/secret.client.ts': `export const secret = () => 'MARK_SECRET'\n`,
        'src/form.ts': plainForm,
      },
    })
    await server.transform('/src/form.ts', 'ssr')
    await server.edit({
      'src/form.ts': `import { secret } from './secret.client'
${valueOf}
export const read = () => valueOf(secret)
`,
    })
    const reached = gate.arm()
    const older = server.import('/src/form.ts')
    await reached
    await server.edit({ 'src/form.ts': plainForm })
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
    gate.release()
    expect((await older).read()).toBe('MARK_SECRET')
    await server.idle()
    expect(asked.filter((a) => a.startsWith('form.ts'))).toEqual([
      'form.ts -> ./secret.client',
    ])
    expect(reports).toEqual([])
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
  })

  test('allowImport is asked once per import across an overtaken compile', async () => {
    const gate = holdPoint()
    const { importProtection, asked } = protection(gate)
    const server = await startDevServer({
      start: { importProtection },
      files: { 'src/lib.ts': marked, 'src/form.ts': plainForm },
    })
    await server.transform('/src/form.ts')
    await server.edit({ 'src/form.ts': readsLib })
    const reached = gate.arm()
    const older = server.transform('/src/form.ts')
    await reached
    await server.edit({ 'src/form.ts': `// edited\n${readsLib}` })
    const newer = server.transform('/src/form.ts')
    gate.release()
    await Promise.all([older, newer])
    expect(asked).toEqual(['form.ts -> ./lib'])
  })
})

describe('Vite dev: what an overtaken answer decides later', () => {
  test("an overtaken answer's import decided at the request: its caller fails under behavior 'error'", async () => {
    const gate = holdPoint()
    const reports: Array<string> = []
    const server = await startDevServer({
      plugins: [holdResolution(gate, './slow', 'ssr')],
      start: {
        importProtection: {
          behavior: 'error',
          onViolation: (info: ViolationInfo) => {
            reports.push(path.basename(info.importer.split('?')[0]!))
          },
        },
      },
      files: {
        'tsconfig.json': JSON.stringify({
          compilerOptions: { verbatimModuleSyntax: true },
        }),
        'src/one.client.ts': `export type T = string\nexport const one = () => 'MARK_ONE'\n`,
        'src/slow.ts': `export const slow = 1\n`,
        'src/form.ts': plainForm,
      },
    })
    await server.transform('/src/form.ts', 'ssr')
    await server.edit({
      'src/form.ts': `import { type T } from './one.client'
import { slow } from './slow'
export const read = (): T | number => slow
`,
    })
    const reached = gate.arm()
    const older = server.import('/src/form.ts')
    await reached
    await server.edit({ 'src/form.ts': plainForm })
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
    gate.release()
    await expect(older).rejects.toThrow()
    await server.idle()
    expect(reports).toEqual([])
  })

  test("an overtaken answer's import decided at the request, requested after a newer commit: its caller fails", async () => {
    const older = holdPoint()
    const newer = holdPoint()
    const analysis = holdPoint()
    const isForm = (id: string | undefined) =>
      id !== undefined && id.split('?')[0]!.endsWith('/src/form.ts')
    const server = await startDevServer({
      plugins: [
        holdResolution(older, './slow', 'ssr'),
        holdResolution(newer, './slow2', 'ssr'),
        {
          name: 'test:hold-after-transform',
          enforce: 'post',
          async transform(_code, id) {
            if (this.environment.name === 'ssr' && isForm(id)) {
              await analysis.wait()
            }
            return null
          },
        },
      ],
      start: { importProtection: { behavior: 'error' } },
      files: {
        'tsconfig.json': JSON.stringify({
          compilerOptions: { verbatimModuleSyntax: true },
        }),
        'src/one.client.ts': `export type T = string\nexport const one = () => 'MARK_ONE'\n`,
        'src/slow.ts': `export const slow = 1\n`,
        'src/slow2.ts': `export const slow2 = 2\n`,
        'src/form.ts': plainForm,
      },
    })
    await server.transform('/src/form.ts', 'ssr')
    await server.edit({
      'src/form.ts': `import { type T } from './one.client'
import { slow } from './slow'
export const read = (): T | number => slow
`,
    })
    const olderReached = older.arm()
    const olderAnswer = server.transform('/src/form.ts', 'ssr')
    await olderReached
    await server.edit({
      'src/form.ts': `import { slow2 } from './slow2'\nexport const read = () => slow2\n`,
    })
    const newerReached = newer.arm()
    const newerAnswer = server.transform('/src/form.ts', 'ssr')
    await newerReached
    const analysisReached = analysis.arm()
    older.release()
    await analysisReached
    newer.release()
    expect(await newerAnswer).toContain('slow2')
    analysis.release()
    await expect(olderAnswer).rejects.toThrow()
  })

  test.each(['before', 'after'] as const)(
    'two overtaken answers naming one edge decided at the request: both callers fail, requested %s the newer commit',
    async (when) => {
      const first = holdPoint()
      const second = holdPoint()
      const newest = holdPoint()
      const firstAnalysis = holdPoint()
      const secondAnalysis = holdPoint()
      const isForm = (id: string | undefined) =>
        id !== undefined && id.split('?')[0]!.endsWith('/src/form.ts')
      const analyses = [firstAnalysis, secondAnalysis]
      let transformed = 0
      const server = await startDevServer({
        plugins: [
          holdResolution(first, './slow', 'ssr'),
          holdResolution(second, './slow', 'ssr'),
          holdResolution(newest, './slow2', 'ssr'),
          {
            name: 'test:hold-after-transform',
            enforce: 'post',
            async transform(_code, id) {
              if (this.environment.name === 'ssr' && isForm(id)) {
                await analyses[transformed++]?.wait()
              }
              return null
            },
          },
        ],
        start: { importProtection: { behavior: 'error' } },
        files: {
          'tsconfig.json': JSON.stringify({
            compilerOptions: { verbatimModuleSyntax: true },
          }),
          'src/one.client.ts': `export type T = string\nexport const one = () => 'MARK_ONE'\n`,
          'src/slow.ts': `export const slow = 1\n`,
          'src/slow2.ts': `export const slow2 = 2\n`,
          'src/form.ts': plainForm,
        },
      })
      await server.transform('/src/form.ts', 'ssr')
      transformed = 0
      const older = async (gate: ReturnType<typeof holdPoint>, n: number) => {
        await server.edit({
          'src/form.ts': `import { type T } from './one.client'
import { slow } from './slow'
export const read = (): T | number => slow + ${n}
`,
        })
        const reached = gate.arm()
        const answer = server.transform('/src/form.ts', 'ssr').then(
          () => 'served',
          () => 'failed',
        )
        await reached
        return { answer }
      }
      const one = await older(first, 1)
      const two = await older(second, 2)
      await server.edit({
        'src/form.ts': `import { slow2 } from './slow2'\nexport const read = () => slow2\n`,
      })
      const newestReached = newest.arm()
      const newestAnswer = server.transform('/src/form.ts', 'ssr')
      await newestReached
      if (when === 'before') {
        first.release()
        second.release()
        expect([await one.answer, await two.answer]).toEqual([
          'failed',
          'failed',
        ])
        newest.release()
        expect(await newestAnswer).toContain('slow2')
        return
      }
      const analysed = [firstAnalysis.arm(), secondAnalysis.arm()]
      first.release()
      second.release()
      await Promise.all(analysed)
      newest.release()
      expect(await newestAnswer).toContain('slow2')
      firstAnalysis.release()
      secondAnalysis.release()
      expect([await one.answer, await two.answer]).toEqual(['failed', 'failed'])
    },
  )

  // Known bug: the file's own compile finds no allowed importer recorded (the
  // answer that asked was overtaken) and serves its mock.
  test.fails(
    'an overtaken importer whose import allowImport allowed loads the real export, without the file allowed as its own importer',
    async () => {
      const gate = holdPoint()
      const server = await startDevServer({
        start: {
          importProtection: {
            behavior: 'mock',
            allowImport: async (info) => {
              if (info.importer.split('?')[0]!.endsWith('/form.ts')) {
                await gate.wait()
                return true
              }
              return false
            },
          },
        },
        files: {
          'src/secret.client.ts': `export const secret = () => 'MARK_SECRET'\n`,
          'src/form.ts': plainForm,
        },
      })
      await server.transform('/src/form.ts', 'ssr')
      await server.edit({
        'src/form.ts': `import { secret } from './secret.client'
${valueOf}
export const read = () => valueOf(secret)
`,
      })
      const reached = gate.arm()
      const older = server.import('/src/form.ts')
      await reached
      await server.edit({ 'src/form.ts': plainForm })
      expect(await server.transform('/src/form.ts', 'ssr')).toContain(
        'MARK_PLAIN',
      )
      gate.release()
      expect((await older).read()).toBe('MARK_SECRET')
    },
  )

  test('a report held in onViolation: the answer it is of was overtaken, the next import is not reported', async () => {
    const gate = holdPoint()
    const reports: Array<string> = []
    const server = await startDevServer({
      start: {
        importProtection: {
          behavior: 'mock',
          onViolation: async (info: ViolationInfo) => {
            reports.push(info.specifier)
            await gate.wait()
          },
        },
      },
      files: {
        'src/one.client.ts': `export const one = () => 'MARK_ONE'\n`,
        'src/two.client.ts': `export const two = () => 'MARK_TWO'\n`,
        'src/form.ts': plainForm,
      },
    })
    await server.transform('/src/form.ts', 'ssr')
    await server.edit({
      'src/form.ts': `import { one } from './one.client'
import { two } from './two.client'
export const read = () => [one(), two()]
`,
    })
    const reached = gate.arm()
    const older = server.transform('/src/form.ts', 'ssr')
    await reached
    await server.edit({ 'src/form.ts': plainForm })
    expect(await server.transform('/src/form.ts', 'ssr')).toContain(
      'MARK_PLAIN',
    )
    gate.release()
    await older
    await server.idle()
    expect(reports).toHaveLength(1)
  })
})

describe('Vite dev: the late pass and the asset load overtaken', () => {
  test("a late module's newer code the late pass does not admit: the older answer warns about nothing", async () => {
    const gate = holdPoint()
    const plainLabel = `export const label = 'MARK_CURRENT_LABEL'\n`
    let generated = plainLabel
    const isLabel = (id: string | undefined) =>
      id !== undefined && id.split('?')[0]!.endsWith('/label.mdx')
    const server = await startDevServer({
      plugins: [
        {
          name: 'test:generate-label-module',
          enforce: 'pre',
          async resolveId(source, importer) {
            if (source === './factory.js' && isLabel(importer)) {
              await gate.wait()
            }
            return null
          },
          transform(_code, id) {
            return isLabel(id) ? { code: generated, map: null } : null
          },
        },
      ],
      files: {
        'node_modules/label-kit/package.json': JSON.stringify({
          name: 'label-kit',
          version: '1.0.0',
          type: 'module',
        }),
        'node_modules/label-kit/factory.js': `export { createServerFn } from '@tanstack/react-start'\n`,
        'node_modules/label-kit/label.mdx': `# label\n`,
      },
    })
    const url = '/node_modules/label-kit/label.mdx'
    const graph = server.vite.environments.client.moduleGraph
    const invalidate = async () => {
      graph.invalidateModule((await graph.getModuleByUrl(url))!)
    }
    await server.transform(url)
    generated = `import { createServerFn } from './factory.js'
export const readLabel = createServerFn().handler(() => 'MARK_PREVIOUS')
`
    await invalidate()
    const reached = gate.arm()
    const older = server.transform(url)
    await reached
    generated = plainLabel
    await invalidate()
    expect(await server.transform(url)).toContain('MARK_CURRENT_LABEL')
    gate.release()
    await older
    await server.idle()
    expectNoDiagnostic(server.diagnostics, {
      severity: 'warning',
      file: 'node_modules/label-kit/label.mdx',
      root: server.root,
    })
  })

  test("an asset load overtaken by its file's edit: the older load reports nothing", async () => {
    const gate = holdPoint()
    const reports: Array<string> = []
    const server = await startDevServer({
      start: {
        importProtection: {
          behavior: 'mock',
          allowImport: async () => {
            await gate.wait()
            return false
          },
          onViolation: (info: ViolationInfo) => {
            reports.push(info.specifier)
          },
        },
      },
      files: { 'src/secret.ts': unmarked },
    })
    await server.transform('/src/secret.ts?raw')
    await server.edit({ 'src/secret.ts': marked })
    const reached = gate.arm()
    const older = server.transform('/src/secret.ts?raw')
    await reached
    await server.edit({ 'src/secret.ts': unmarked })
    expect(await server.transform('/src/secret.ts?raw')).not.toContain(
      'server-only',
    )
    gate.release()
    await older
    await server.idle()
    expect(reports).toEqual([])
  })
})

describe('Vite dev: outputs of one text', () => {
  // No hot update runs, so no later request of the SSR module can stand in for
  // the held one.
  test('two outputs of one text in one environment both stand: the handler answers, the module reports', async () => {
    let moduleTransforms = 0
    let held: { reached: () => void; release: Promise<void> } | null = null
    let handlerArrived: (() => void) | null = null
    const isFns = (id: string | undefined) =>
      id !== undefined && id.split('?')[0]!.endsWith('/src/fns.ts')
    const plugin: Plugin = {
      name: 'test:hold-in-transform',
      enforce: 'pre',
      transform: {
        order: 'pre',
        handler(_code, id) {
          if (this.environment.name === 'ssr' && isFns(id)) {
            if (id.includes('?')) {
              handlerArrived?.()
            } else {
              moduleTransforms++
            }
          }
          return null
        },
      },
      async resolveId(source, importer) {
        if (
          this.environment.name === 'ssr' &&
          source === './helper' &&
          isFns(importer) &&
          !importer!.includes('?') &&
          moduleTransforms > 0 &&
          held
        ) {
          const hold = held
          held = null
          hold.reached()
          await hold.release
        }
        return null
      },
    }
    const { importProtection, reports } = protection(null)
    const server = await startBrowserStartDevServer({
      plugins: [plugin],
      start: { importProtection },
      files: {
        ...startRequestFiles,
        'src/helper.ts': `export const helper = (marker: string) => marker\n`,
        'src/secret.client.ts': `export const secret = 'MARK_SECRET'\n`,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { helper } from './helper'
import { secret } from './secret.client'
export const top = secret
export const fn = createServerFn().handler(() => helper('MARK_NEW'))
`,
      },
    })
    const { result: url } = await runViteClient(
      server,
      '/src/fns.ts',
      'return entry.fn.url',
    )
    if (moduleTransforms !== 0) {
      throw new Error('test: the SSR module was compiled before the row')
    }
    const timedOut = (what: string) =>
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`test: ${what}`)), 10_000),
      )
    let release!: () => void
    const reached = new Promise<void>((r) => {
      held = {
        reached: r,
        release: new Promise<void>((done) => (release = done)),
      }
    })
    const module = server.transform('/src/fns.ts', 'ssr')
    await Promise.race([reached, timedOut('no transform held')])
    const arrived = new Promise<void>((r) => (handlerArrived = r))
    const call = callServerFn(server, url as string)
    await Promise.race([arrived, timedOut('no handler request')])
    await new Promise((r) => setTimeout(r, 100))
    release()
    expect(await call).toBe('MARK_NEW')
    await module
    await server.idle()
    expect(reports).toEqual(['fns.ts -> ./secret.client'])
    expect(moduleTransforms).toBe(1)
  })
})
