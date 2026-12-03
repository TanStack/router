/**
 * A refusal in a Vue `<script setup>` block on a Vite dev server points at the
 * binding's declaration in the SFC, not at the object the plugin generates for
 * the template (SPEC §5.7, J4.5; KNOWN-BUGS.md).
 */
import { describe, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import {
  compileError,
  createStartHost,
  expectCompileError,
} from '../regression-helpers'
import type { StartHost } from '../regression-helpers'

const builder = `import { createServerFn } from '@tanstack/vue-start'
export const base = createServerFn()
export const label = 'x'
`

const sfc = (
  script: string,
  lang?: 'ts',
) => `<script setup${lang ? ` lang="${lang}"` : ''}>
${script}
</script>

<template>
  <p>page</p>
</template>
`

let devHost: Promise<StartHost> | undefined
const openDevHost = closeAfterAll()

async function refusalOf(source: string) {
  devHost ??= openDevHost(() => createStartHost({ framework: 'vue' }))
  const startCase = await (
    await devHost
  ).case({
    'b.ts': builder,
    'Page.vue': source,
    'module.ts': `export { default } from './Page.vue'\n`,
  })
  return compileError(startCase, 'client', 'Page.vue')
}

describe('vite dev', () => {
  test.each([
    {
      name: 'an imported builder',
      source: sfc(`import { ref } from 'vue'
import { base } from './b'
const count = ref(0)
console.log(count)`),
      at: `import { base } from './b'`,
    },
    {
      name: 'a local holding an open builder (lang="ts")',
      source: sfc(
        `import { ref } from 'vue'
import { createMiddleware } from '@tanstack/vue-start'
const count = ref(0)
const open = createMiddleware({ type: 'function' })
const m = open.server(async ({ next }) => next())
console.log(m, count)`,
        'ts',
      ),
      at: `const open = createMiddleware({ type: 'function' })`,
    },
  ])(
    'a <script setup> block handing $name to its template is refused at its declaration in the SFC',
    async ({ source, at }) => {
      const refusal = await refusalOf(source)
      expectCompileError(refusal, { source, at })
    },
  )

  // SPEC J4.12: an importer reads the SFC's file, not this output, so it cannot follow the namespace
  test('a <script> block re-exporting the package namespace is refused at the export', async () => {
    const source = `<script lang="ts">
import * as Start from '@tanstack/vue-start'
export { Start }
export default {}
</script>

<template>
  <p>page</p>
</template>
`
    expectCompileError(await refusalOf(source), { source, at: 'Start }' })
  })

  test('an escape the author wrote in a <script setup lang="ts"> block is refused', async () => {
    const source = sfc(
      `import { base } from './b'
const own = { base }
console.log(own)`,
      'ts',
    )
    expectCompileError(await refusalOf(source), {
      source,
      at: 'const own = { base }',
    })
  })
})
