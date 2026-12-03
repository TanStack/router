/**
 * An Rsbuild dev server whose first route generation fails (two routes of
 * one path) starts and reports the error, and serves the app once the routes
 * are fixed. Alone in its process: no route set was published before.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { documentRootFile, routerFile } from '../../request-probe'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'

const route = (
  path: string,
  mark: string,
) => `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${path}')({ component: () => <p>${mark}</p> })
`

test('a duplicate route at the start is reported; the fixed app renders', async () => {
  const server = await startRsbuildStartDevServer({
    browser: true,
    files: {
      'src/router.ts': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'src/routes/a.tsx': route('/a', 'MARK_PAGE_A'),
      'src/routes/(group)/a.tsx': route('/(group)/a', 'MARK_GROUP_A'),
      'src/entry.ts': `export {}\n`,
    },
  })
  expectDiagnostic(server.diagnostics, { severity: 'error' })
  await server.edit({ 'src/routes/(group)/a.tsx': null })
  await expect
    .poll(
      async () => {
        const response = await fetch(new URL('/a', server.url!))
        return (await response.text()).replace(/<!-- -->/g, '')
      },
      { timeout: 20_000 },
    )
    .toContain('MARK_PAGE_A')
})
