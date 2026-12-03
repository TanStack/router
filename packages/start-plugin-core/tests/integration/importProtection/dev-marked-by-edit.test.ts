/**
 * Vite dev: an edit marks an imported module server-only, the importer unchanged.
 * The importer is compiled again first and takes the mock: reported at the import only.
 */
import { describe, expect, test } from 'vitest'
import {
  relevantViolations,
  startProtectedDevServer,
  violationLabel,
} from '../../importProtection/start-apps'
import { startDevServer } from '../../dev-server'
import { modulesContaining } from './hosts'
import type { ExpectedViolation } from '../../importProtection/start-apps'

const markedApp = (head: string) => ({
  'src/b.ts': `${head}export const widget = () => 'MARK_B_CODE'\n`,
  'src/a.ts': `import { widget } from './b'
export const read = () => widget()
`,
  'src/entry.ts': `import { read } from './a'\nconsole.log(read())\n`,
})
const marker = `import '@tanstack/react-start/server-only'\n`
/** The use of `widget` in `src/a.ts`, its import, or the marker. */
const markerViolation: ExpectedViolation = {
  environment: 'client',
  use: 'src/a.ts:2:27',
  also: ['src/a.ts:1', 'src/b.ts:1'],
}

describe('Vite dev: an edit that marks an imported module server-only', () => {
  test('the importer unchanged: reported once, at the import, and the importer gets the mock', async () => {
    const server = await startProtectedDevServer(markedApp(''))
    expect(
      modulesContaining(await server.load('/src/entry.ts'), 'MARK_B_CODE'),
    ).not.toEqual([])
    expect(server.violations).toEqual([])
    await server.edit({ 'src/b.ts': markedApp(marker)['src/b.ts'] })
    expect(
      modulesContaining(await server.load('/src/entry.ts'), 'MARK_B_CODE'),
    ).toEqual([])
    expect(relevantViolations(server, [markerViolation])).toEqual([
      violationLabel(markerViolation),
    ])
  })
})

describe('Vite dev: an edit that marks a .server module an import names only as a type', () => {
  // (verbatimModuleSyntax keeps the import: the bundler requests its edge module)
  test('the marker is reported too, after the file rule', async () => {
    const told: Array<string> = []
    const server = await startDevServer({
      start: {
        importProtection: {
          behavior: 'mock',
          mockAccess: 'off',
          onViolation: (info) => {
            told.push(`${info.type} ${info.specifier}`)
          },
        },
      },
      files: {
        'tsconfig.json': JSON.stringify({
          compilerOptions: { verbatimModuleSyntax: true },
        }),
        'src/values.server.ts': `export interface Value {
  x: number
}
export const v = 1
`,
        'src/a.ts': `import { Value } from './values.server'
export type Item = Value
export const a = 1
`,
        'src/entry.ts': `import { a } from './a'\n;(globalThis as any).a = a\n`,
      },
    })
    await server.load('/src/entry.ts')
    await server.edit({
      'src/values.server.ts': `${marker}export interface Value {
  x: number
}
export const v = 1
`,
    })
    await server.load('/src/entry.ts')
    expect(told).toEqual(['file ./values.server', 'marker ./values.server'])
  })
})
