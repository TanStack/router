/** Vite dev: an allowed import of a pre-bundled CommonJS dependency gets its pre-bundled module (SPEC J6.1). */
import { expect, test } from 'vitest'
import { runViteClient, startBrowserProtectedDevServer } from './client-pages'

test('an allowed import of a pre-bundled CommonJS dependency gets its exports', async () => {
  const server = await startBrowserProtectedDevServer(
    {
      'node_modules/some-lib/package.json': JSON.stringify({
        name: 'some-lib',
        main: './index.js',
      }),
      'node_modules/some-lib/index.js': `exports.track = () => 'MARK_TRACK'\n`,
      'src/lib/analytics.ts': `import { track } from 'some-lib'
export const read = () => track()
`,
      'src/entry.ts': `export { read } from './lib/analytics'\n`,
    },
    {
      client: { specifiers: ['some-lib'] },
      allowImport: (info) => info.importer.endsWith('/src/lib/analytics.ts'),
    },
  )
  const { result } = await runViteClient(
    server,
    '/src/entry.ts',
    'return String(entry.read())',
  )
  expect(result).toBe('MARK_TRACK')
})
