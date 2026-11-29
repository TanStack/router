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
