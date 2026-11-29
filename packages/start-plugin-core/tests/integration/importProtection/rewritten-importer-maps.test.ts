// A Vite dev module whose denied import is mocked still maps to its own source (SPEC G6, J6.8).
import { describe, test } from 'vitest'
import {
  expectMapsTo,
  inlineSourceMap,
  positionAt,
  tokenOffsets,
} from '@tanstack/compiler-test-utils/source-maps'
import { startProtectedDevServer } from '../../importProtection/start-apps'

const importer = (denied: string) => `import { value } from '${denied}'
const unrelated = 'MARK_UNRELATED'
export const fail = (): never => { throw new Error('MARK_THROWN ' + unrelated + String(typeof value)) }
`

describe.each([
  { environment: 'client', denied: './secret.server' },
  { environment: 'ssr', denied: './widget.client' },
])('$environment', ({ environment, denied }) => {
  test('the throw after a mocked import maps to its original line', async () => {
    const server = await startProtectedDevServer(
      {
        'src/secret.server.ts': `export const value = () => 'MARK_SECRET'\n`,
        'src/widget.client.ts': `export const value = () => 'MARK_CLIENT'\n`,
        'src/mapped.ts': importer(denied),
        'src/entry.ts': `export * from './mapped'\n`,
      },
      { mockAccess: 'off' },
    )
    const served =
      await server.vite.environments[environment]!.transformRequest(
        '/src/mapped.ts',
      )
    const code = served!.code
    const map = (served!.map ?? inlineSourceMap(code)) as Parameters<
      typeof expectMapsTo
    >[0]
    const [throwAt] = tokenOffsets(code, { throw: true })
    expectMapsTo(map, positionAt(code, throwAt!), {
      file: 'src/mapped.ts',
      root: server.root,
      mapUrl: server.file('src/mapped.ts'),
      line: 3,
    })
  })
})
