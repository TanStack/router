/**
 * An Rsbuild dev server (RSC on) whose server compiler puts a denied file in
 * a user layer, imported by an exempt file: the import is real in the
 * layer's environment (SPEC J6.7) and unreported; once only a checked file
 * reaches it, it is mocked and reported.
 */
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import { recorder, summary } from './rsc-environments-app'
import { startRscRsbuildDevServer } from './rsc-serial'

const route = (
  from: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { read } from '../${from}'
const label = createIsomorphicFn()
  .server(() => String(read()))
  .client(() => 'client control')
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main data-testid="label">{label()}</main>
}
`

const importer = `import { denied } from './private.client'
export function read() {
  return denied()
}
`

/** A module reading the file through `import.meta.webpackContext`. */
const patternImporter = `const files = import.meta.webpackContext('./', {
  recursive: false,
  regExp: /^\\.\\/private\\.client\\.ts$/,
})
export function read() {
  return files('./private.client.ts').denied()
}
`

async function label(url: string): Promise<string | undefined> {
  const html = await (await fetch(new URL('/', url))).text()
  return /data-testid="label">([^<]*)</.exec(html)?.[1]
}

describe('Rsbuild dev with RSC, a denied file in a layer of the user', () => {
  test("an exempt file's import of it is real, after an edit of it too; a checked file's is mocked and reported", async () => {
    const { violations, start } = recorder('mock')
    const server = await startRscRsbuildDevServer({
      browser: true,
      start: {
        importProtection: {
          ...start.importProtection,
          exclude: ['**/feature.ts'],
        },
      },
      config: {
        tools: {
          rspack: (
            config: { module: { rules?: Array<unknown> } },
            { environment }: { environment: { name: string } },
          ) => {
            if (environment.name === 'ssr') {
              ;(config.module.rules ??= []).push({
                test: /private\.client\.ts$/,
                layer: 'reports',
              })
            }
          },
        },
      },
      files: {
        'src/routes/index.tsx': route('feature'),
        'src/feature.ts': importer,
        'src/private.client.ts': `export const denied = () => 'EXPECTED_ROUTE_LABEL'\n`,
      },
    })
    const printed = () =>
      findDiagnostics(server.diagnostics, {
        severity: 'warning',
        file: 'src/private.client.ts',
      })
    expect(await label(server.url!)).toBe('EXPECTED_ROUTE_LABEL')
    expect({ violations, printed: printed() }).toEqual({
      violations: [],
      printed: [],
    })
    await server.edit({
      'src/private.client.ts': `export const denied = () => 'EDITED_ROUTE_LABEL'\n`,
    })
    expect(await label(server.url!)).toBe('EDITED_ROUTE_LABEL')
    expect({ violations, printed: printed() }).toEqual({
      violations: [],
      printed: [],
    })
    await server.edit({
      'src/pattern.ts': patternImporter,
      'src/routes/index.tsx': route('pattern'),
    })
    expect(await label(server.url!)).toBe('[import-protection mock]')
    expect(summary(violations)).toEqual([
      'ssr server file private.client.ts -> src/private.client.ts',
    ])
    await server.edit({
      'src/checked.ts': importer,
      'src/routes/index.tsx': route('checked'),
    })
    expect(await label(server.url!)).toBe('[import-protection mock]')
    expect(summary(violations)).toContain(
      'ssr server file checked.ts -> ./private.client',
    )
  })
})
