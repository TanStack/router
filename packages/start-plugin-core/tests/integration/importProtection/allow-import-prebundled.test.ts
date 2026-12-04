/** Vite dev: an allowed import of a pre-bundled CommonJS dependency gets its pre-bundled module (SPEC J6.1). */
import { expect, test } from 'vitest'
import { runViteClient, startBrowserProtectedDevServer } from './client-pages'

const someLib = {
  'node_modules/some-lib/package.json': JSON.stringify({
    name: 'some-lib',
    main: './index.js',
  }),
  'node_modules/some-lib/index.js': `exports.track = () => 'MARK_TRACK'\n`,
}
const analytics = `import { track } from 'some-lib'
export const read = () => track()
`
const allowAnalytics = {
  client: { specifiers: ['some-lib'] },
  allowImport: (info: { importer: string }) =>
    info.importer.endsWith('/src/lib/analytics.ts'),
}

test('an allowed import of a pre-bundled CommonJS dependency gets its exports', async () => {
  const server = await startBrowserProtectedDevServer(
    {
      ...someLib,
      'src/lib/analytics.ts': analytics,
      'src/entry.ts': `export { read } from './lib/analytics'\n`,
    },
    allowAnalytics,
  )
  const { result } = await runViteClient(
    server,
    '/src/entry.ts',
    'return String(entry.read())',
  )
  expect(result).toBe('MARK_TRACK')
})

// the optimizer's first crawl doesn't see the import: the allowed import
// itself has the dependency pre-bundled, as Vite does for any bare import
test('an allowed import of a CommonJS dependency added while dev runs gets its exports', async () => {
  const server = await startBrowserProtectedDevServer(
    {
      ...someLib,
      'src/lib/analytics.ts': `export const read = () => 'NONE'\n`,
      'src/entry.ts': `export { read } from './lib/analytics'\n`,
    },
    allowAnalytics,
  )
  const before = await runViteClient(
    server,
    '/src/entry.ts',
    'return String(entry.read())',
  )
  expect(before.result).toBe('NONE')
  await server.edit({ 'src/lib/analytics.ts': analytics })
  const { result } = await runViteClient(
    server,
    '/src/entry.ts',
    'return String(entry.read())',
  )
  expect(result).toBe('MARK_TRACK')
})
