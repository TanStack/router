/**
 * An Rsbuild build whose user rule puts `.mjs` files (as import protection's
 * edge modules are) in a layer: a live denied import still fails the build
 * with `behavior: 'error'`, and gets its mock with `behavior: 'mock'`.
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rejection } from '../../importProtection/start-apps'

describe('Rsbuild build, a user rule putting .mjs files in a layer', () => {
  test.each([
    { name: 'no such rule', rules: [] },
    { name: 'the rule', rules: [{ test: /\.mjs$/, layer: 'libraries' }] },
  ])(
    'with $name, a live denied import fails the build and is reported in ssr',
    async ({ rules }) => {
      const reported: Array<string> = []
      const failed = await rejection(
        buildStart({
          bundler: 'rsbuild',
          entry: { client: 'src/client.ts', ssr: 'src/server.ts' },
          files: {
            'src/client.ts': `export const client = 1\n`,
            'src/server.ts': `export { read } from './feature'\n`,
            'src/feature.ts': `import { denied } from './private.client'
export function read() {
  return denied()
}
`,
            'src/private.client.ts': `export const denied = () => 'DENIED'\n`,
          },
          rsbuildConfig: {
            environments: { ssr: { tools: { rspack: { module: { rules } } } } },
          },
          start: {
            importProtection: {
              behavior: 'error',
              onViolation: (info: { env: string; specifier: string }) => {
                reported.push(`${info.env} ${info.specifier}`)
              },
            },
          } as never,
        }),
      )
      expect(failed).toBeInstanceOf(Error)
      expect([...new Set(reported)]).toEqual(['ssr ./private.client'])
    },
  )

  test('with the rule and behavior mock, the server gets the mock of the denied import', async () => {
    const built = await buildStart({
      bundler: 'rsbuild',
      entry: { client: 'src/client.ts', ssr: 'src/server.ts' },
      files: {
        'src/client.ts': `export const client = 1\n`,
        'src/server.ts': `export { read } from './feature'\n`,
        'src/feature.ts': `import { denied } from './private.client'
export function read() {
  return denied()
}
`,
        'src/private.client.ts': `export const denied = () => 'MARK_DENIED'\n`,
      },
      rsbuildConfig: {
        environments: {
          ssr: {
            tools: {
              rspack: {
                module: { rules: [{ test: /\.mjs$/, layer: 'libraries' }] },
              },
            },
          },
        },
      },
      start: { importProtection: { behavior: 'mock' } } as never,
    })
    expect(built.violations.map((v) => `${v.env} ${v.specifier}`)).toEqual([
      'ssr ./private.client',
    ])
    expect(built.ssr.where(/MARK_DENIED/)).toBe('nowhere')
  })

  test('a client rule putting the app in a layer: a mock used in the client reports the client environment', async () => {
    const built = await buildStart({
      bundler: 'rsbuild',
      entry: 'src/entry.ts',
      files: {
        'src/entry.ts': `import { denied } from './private.server'
export const read = () => denied()
`,
        'src/private.server.ts': `export const denied = () => 'MARK_DENIED'\n`,
      },
      rsbuildConfig: {
        environments: {
          client: {
            tools: {
              rspack: { module: { rules: [{ test: /\.ts$/, layer: 'ui' }] } },
            },
          },
        },
      },
      start: { importProtection: { behavior: 'mock' } } as never,
    })
    const { result } = await built.client.run(`const logged = []
console.error = (...args) => logged.push(String(args[0]?.message ?? args[0]))
entry.read()
return logged`)
    expect(result).toEqual([expect.stringMatching(/ the client environment/)])
  })
})
