/**
 * Router-core's server entries required first by a CommonJS server, in their
 * own Node process (Node's conditions, no `NODE_ENV`).
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

// Bug: requiring `@tanstack/router-core/isServer` (or `ssr/server`) first
// printed Node's warning "Accessing non-existent property 'replaceRouteChunk'
// of module exports inside circular dependency".
// Source: the server `isServer` entry re-exports the server route loader,
// whose `load-client` import loads `router`, which read `replaceRouteChunk`
// from the still-loading `load-client`.
// Impact: every such server outside `NODE_ENV=production` warned at startup.
test.each([
  '@tanstack/router-core/isServer',
  '@tanstack/router-core/ssr/server',
])('requiring %s first prints no warning', async (entry) => {
  const { NODE_ENV: _, ...env } = process.env
  const { stderr } = await promisify(execFile)(
    process.execPath,
    ['-e', `require(${JSON.stringify(entry)})`],
    { cwd: import.meta.dirname, env },
  )

  expect(stderr).toBe('')
})
