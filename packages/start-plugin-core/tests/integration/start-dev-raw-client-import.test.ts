/**
 * Vite development: a client module that imports a server function's file
 * only as text (`?raw`) does not reference the function, so a client call of
 * it gets the development warning that a production build refuses it.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { startDevServerShared, startRequestFiles } from '../dev-server'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

const timeout = 60_000

const files = {
  ...startRequestFiles,
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_RAW')
`,
  'src/client.ts': `import text from './fns.ts?raw'
export default text.length
`,
}

const id = Buffer.from(
  JSON.stringify({ f: 'src/fns.ts', k: 'internal' }),
  'utf8',
).toString('base64url')

describe('vite dev: a raw-only client import of a server function file', () => {
  let server: DevServer
  const opening = closeAfterAll()
  beforeAll(async () => {
    server = await opening(() => startDevServerShared({ listen: true, files }))
  }, timeout)

  test('a client call of the function gets the client-origin warning', async () => {
    expect((await server.fetch('/src/client.ts')).status).toBe(200)
    expect((await server.fetch('/src/fns.ts?raw')).status).toBe(200)
    const response = await fetch(new URL(`/_serverFn/${id}`, server.url), {
      headers: {
        'x-tsr-serverFn': 'true',
        'sec-fetch-site': 'same-origin',
        accept: 'application/json',
      },
    })
    expect(await response.text()).toContain('MARK_RAW')
    expect(
      server.logs.filter((log) =>
        log.includes('src/fns.ts was called from the client'),
      ),
    ).toHaveLength(1)
  })
})
