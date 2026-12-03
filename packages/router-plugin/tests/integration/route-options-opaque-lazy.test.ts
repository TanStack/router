/**
 * Route options a lazy route file imports from another module, built with
 * `deleteNodes`: the report says what is lost in a lazy file (never split, so
 * only the options `deleteNodes` lists) and offers the lazy constructor.
 */
import { expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { build, rootRoute } from '../build-harness'

const RP = '@tanstack/react-router'

test('a lazy route file: the report has no code-splitting clause and offers createLazyFileRoute', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    pluginOptions: { codeSplittingOptions: { deleteNodes: ['ssr'] } },
    files: {
      'routes/__root.tsx': rootRoute,
      'routes/x.tsx': `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/x')({})
`,
      'routes/x.lazy.tsx': `import { createLazyFileRoute } from '${RP}'
import { options } from './-x.options'
export const Route = createLazyFileRoute('/x')(options)
`,
      'routes/-x.options.tsx': `export const options = { component: () => 'MARK_X_PAGE' }\n`,
      'entry.ts': `export { routeTree } from './routeTree.gen'\n`,
    },
  })
  const warning = expectDiagnostic([...app.warnings, ...app.consoleMessages], {
    severity: 'warning',
    file: 'routes/x.lazy.tsx',
    root: app.root,
  })
  expect(warning.text).not.toContain('not code-split')
  expect(warning.text).toContain('createLazyFileRoute(')
})
