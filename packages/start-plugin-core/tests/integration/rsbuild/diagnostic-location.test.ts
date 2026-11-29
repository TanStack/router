// A Start compile error or warning on Rsbuild carries its position as the
// stats' `moduleName` and `loc`, which Rsbuild prints (SPEC G5, §5.7).
import { describe, expect, test } from 'vitest'
import { diagnosticPosition } from '@tanstack/compiler-test-utils/diagnostics'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import type { RsbuildPlugin } from '@rsbuild/core'

interface Located {
  severity: 'error' | 'warning'
  moduleName?: string
  loc?: string
  message: string
}

function recordLocations(): { plugin: RsbuildPlugin; seen: Array<Located> } {
  const seen: Array<Located> = []
  return {
    seen,
    plugin: {
      name: 'test:diagnostic-locations',
      setup(api) {
        api.onAfterEnvironmentCompile(({ stats }) => {
          const json = stats?.toJson({
            all: false,
            errors: true,
            warnings: true,
          })
          for (const severity of ['error', 'warning'] as const) {
            for (const entry of json?.[`${severity}s`] ?? []) {
              seen.push({
                severity,
                moduleName: entry.moduleName,
                loc: entry.loc,
                message: entry.message,
              })
            }
          }
        })
      },
    },
  }
}

function locationsOf(seen: Array<Located>, file: string, marker: RegExp) {
  return seen
    .filter(
      (entry) =>
        entry.moduleName?.replace(/^\.\//, '') === file &&
        marker.test(entry.message),
    )
    .map(({ severity, loc }) => ({ severity, loc }))
}

const escapingSource = `import { createServerFn } from '@tanstack/react-start'
import { wrap } from './wrap'
export const reveal = wrap(createServerFn()).handler(async () => 'MARK_SERVER_SECRET')
`
const wrapSource = `export function wrap(builder: any) {
  return Object.assign(builder, {})
}
`
const serverParamSource = `import { createMiddleware } from '@tanstack/react-start'
export const requireRole = (role: string) =>
  createMiddleware().server(async ({ next }) => {
    if (role === 'none') {
      throw new Error('no')
    }
    return next()
  })
`

const at = (source: string, needle: string) => {
  const { line, column } = diagnosticPosition(source, needle)
  return `${line}:${column}`
}

describe('rsbuild build', () => {
  test('a compile error is located at its position', async () => {
    const { plugin, seen } = recordLocations()
    await expect(
      buildStart({
        bundler: 'rsbuild',
        files: {
          'src/wrap.ts': wrapSource,
          'src/fns.ts': escapingSource,
          'src/entry.ts': `export { reveal } from './fns'\n`,
        },
        entry: 'src/entry.ts',
        rsbuildConfig: { plugins: [plugin] },
      }),
    ).rejects.toBeInstanceOf(StartBuildError)
    expect(locationsOf(seen, 'src/fns.ts', /createServerFn|builder/)).toEqual([
      { severity: 'error', loc: at(escapingSource, 'createServerFn())') },
    ])
  })

  test('a compile warning is located at its position', async () => {
    const { plugin, seen } = recordLocations()
    await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/role.ts': serverParamSource,
        'src/entry.ts': `export { requireRole } from './role'\n`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: { plugins: [plugin] },
    })
    const located = locationsOf(seen, 'src/role.ts', /`role`/)
    expect(located).not.toEqual([])
    expect(located).toEqual(
      located.map(() => ({
        severity: 'warning',
        loc: at(serverParamSource, 'role: string'),
      })),
    )
  })

  // Rsbuild prints a loader's message without the plugin's name.
  test("a compile error and a warning say they are Start's", async () => {
    const { plugin, seen } = recordLocations()
    await expect(
      buildStart({
        bundler: 'rsbuild',
        files: {
          'src/wrap.ts': wrapSource,
          'src/fns.ts': escapingSource,
          'src/role.ts': serverParamSource,
          'src/entry.ts': `export { reveal } from './fns'\nexport { requireRole } from './role'\n`,
        },
        entry: 'src/entry.ts',
        rsbuildConfig: { plugins: [plugin] },
      }),
    ).rejects.toBeInstanceOf(StartBuildError)
    const ours = seen.filter(({ moduleName }) =>
      /src\/(?:fns|role)\.ts$/.test(moduleName ?? ''),
    )
    expect(ours.map(({ severity }) => severity).sort()).toEqual(
      expect.arrayContaining(['error', 'warning']),
    )
    for (const { message } of ours) {
      expect(message).toContain('[tanstack-start] ')
      expect(message).not.toContain('[tanstack-start] [')
    }
  })
})

describe('rsbuild dev', () => {
  test('a compile error and a warning are located at their positions', async () => {
    const { plugin, seen } = recordLocations()
    await startRsbuildStartDevServer({
      files: {
        'src/wrap.ts': wrapSource,
        'src/fns.ts': escapingSource,
        'src/role.ts': serverParamSource,
        'src/entry.ts': `export { reveal } from './fns'
export { requireRole } from './role'
`,
      },
      config: { plugins: [plugin] },
    })
    expect(
      locationsOf(seen, 'src/fns.ts', /createServerFn|builder/).filter(
        ({ severity }) => severity === 'error',
      ),
    ).toContainEqual({
      severity: 'error',
      loc: at(escapingSource, 'createServerFn())'),
    })
    const warnings = locationsOf(seen, 'src/role.ts', /`role`/)
    expect(warnings).not.toEqual([])
    expect(warnings).toEqual(
      warnings.map(() => ({
        severity: 'warning',
        loc: at(serverParamSource, 'role: string'),
      })),
    )
  })
})
