/**
 * A server fn in a Vue SFC's `<script lang="ts">` block builds through `vite
 * build`: the SFC is in the client build, and the server-only module its
 * handler reads is not.
 */
import { expect, test } from 'vitest'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { createStartHost } from '../regression-helpers'

test.for([
  {
    name: 'build: a server fn in a <script lang="ts"> block',
    input: '(globalThis as any).input as string',
  },
  {
    name: 'build: a server fn in a <script lang="ts"> block may use angle-bracket type assertions',
    input: '<string>(globalThis as any).input',
  },
])('$name', async ({ input }) => {
  const host = await closeAtEnd(() =>
    createStartHost({ framework: 'vue', serve: false }),
  )
  const startCase = await host.case({
    'Page.vue': `<script lang="ts">
import { createServerFn } from '@tanstack/vue-start'
import { db } from './db.server'
const input = ${input}
export const fn = createServerFn().handler(async () => db.x(input))
export default {}
</script>

<template>
  <p>page</p>
</template>
`,
    'db.server.ts': `export const db = { x: (input: string) => 'MARK_DB_SERVER:' + input }\n`,
    'module.ts': `export { fn } from './Page.vue'\n`,
  })
  const build = await host.build()
  const client = build.environments.client!.chunks
  expect(
    client.some((chunk) =>
      chunk.moduleIds.some((id) => id.startsWith(startCase.file('Page.vue'))),
    ),
  ).toBe(true)
  for (const chunk of client) {
    expect(chunk.code, chunk.fileName).not.toContain('MARK_DB_SERVER')
  }
})
