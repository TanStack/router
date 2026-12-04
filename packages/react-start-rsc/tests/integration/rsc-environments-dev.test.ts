/**
 * Rsbuild dev with RSC: a file both the `ssr` and the `rsc` layer import is
 * a module of each, compiled, resolved, judged by import protection and
 * built again in its own environment; `allowImport` is asked once per
 * import and environment, as on Vite.
 */
import { describe, expect, test } from 'vitest'
import {
  calls,
  environmentsFiles,
  expectPage,
  recorder,
  summary,
} from './rsc-environments-app'
import { startRscDevServer, startRscRsbuildDevServer } from './rsc-serial'

const secretViolations = [
  'rsc server file label.ts -> ./secret.client',
  'ssr server file label.ts -> ./secret.client',
]

describe('Rsbuild dev with RSC: a file in both compile environments', () => {
  test('a dependency only the rsc environment resolves gains a client-only marker: its importer is built again and mocks it in rsc only', async () => {
    const { violations, start } = recorder(
      'mock',
      (info) => info.specifier === './secret.client',
    )
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: environmentsFiles,
    })
    const real = {
      route: 'MARK_SECRET MARK_WHERE_PLAIN',
      server: 'MARK_SECRET MARK_WHERE_SERVER',
      boxes: 2,
    }
    await expectPage(server.url!, real)
    // no event on `label.ts`: only its `rsc` plan reads `where/server.ts`
    await server.edit({
      'src/where/server.ts': `import '@tanstack/react-start/client-only'
export const where = () => 'MARK_WHERE_SERVER'
`,
    })
    await expectPage(server.url!, {
      ...real,
      server: 'MARK_SECRET [import-protection mock]',
    })
    expect(summary(violations)).toEqual([
      'rsc server marker label.ts -> #where',
    ])
    // its `rsc` module only: the SSR one is not stale
    expect(
      server.rebuiltBy.ssr?.filter((file) => file === 'src/lib/label.ts'),
    ).toEqual(['src/lib/label.ts'])
  })

  test('allowImport is asked once for each environment of an import a file of both makes', async () => {
    const { asked, start } = recorder('error', () => true)
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: environmentsFiles,
    })
    await expectPage(server.url!, {
      route: 'MARK_SECRET MARK_WHERE_PLAIN',
      server: 'MARK_SECRET MARK_WHERE_SERVER',
      boxes: 2,
    })
    expect(calls(asked).sort()).toEqual(secretViolations)
  })

  test("a denied import of the rsc environment is served its mock, and each environment's is reported", async () => {
    const { violations, start } = recorder('mock')
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: environmentsFiles,
    })
    const html = await expectPage(server.url!, {
      route: expect.stringContaining('MARK_WHERE_PLAIN'),
      server: expect.stringContaining('MARK_WHERE_SERVER'),
      boxes: 2,
    } as never)
    expect(html).not.toContain('MARK_SECRET')
    expect(summary(violations)).toEqual(secretViolations)
  })

  test('each environment judges the file its own conditions resolve', async () => {
    const { violations, start } = recorder('mock')
    const server = await startRscRsbuildDevServer({
      browser: true,
      start,
      files: {
        ...environmentsFiles,
        'package.json': JSON.stringify({
          name: 'app',
          private: true,
          type: 'module',
          imports: {
            '#where': {
              'react-server': './src/where/server.client.ts',
              default: './src/where/plain.ts',
            },
          },
        }),
        'src/where/server.client.ts': `export const where = () => 'MARK_WHERE_DENIED'\n`,
        'src/lib/label.ts': `import { where } from '#where'
export const label = () => where()
`,
      },
    })
    const html = await expectPage(server.url!, {
      route: 'MARK_WHERE_PLAIN',
      server: expect.any(String),
      boxes: 2,
    } as never)
    expect(html).not.toContain('MARK_WHERE_DENIED')
    expect(summary(violations)).toEqual(['rsc server file label.ts -> #where'])
  })
})

describe('Vite dev with RSC: a file in both environments', () => {
  test('allowImport is asked once for each environment of an import a file of both makes', async () => {
    const { asked, start } = recorder('error', () => true)
    const server = await startRscDevServer({
      listen: true,
      start,
      files: environmentsFiles,
    })
    const page = await server.fetch('/')
    expect(page.status).toBe(200)
    expect(page.body).toContain('MARK_SECRET MARK_WHERE_PLAIN')
    expect(page.body).toContain('MARK_SECRET MARK_WHERE_SERVER')
    expect(calls(asked).sort()).toEqual(secretViolations)
  })
})
