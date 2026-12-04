// Rsbuild build: a script Rspack types as an asset (Rsbuild's own `with { type:
// 'text' }` rule, `new URL(…, import.meta.url)`) is the file as it is, not
// Start's output; the same file imported as code is compiled.
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'

const fns = `import { createServerFn } from '@tanstack/react-start'
export const getSecret = createServerFn().handler(async () => 'MARK_HANDLER')
`

describe('rsbuild build: a script naming a Start API, read as an asset', () => {
  test('its text (import attribute) and its URL’s bytes are the file; its import as code is compiled', async () => {
    const { client } = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/fns.ts': fns,
        'src/entry.ts': `// @ts-ignore (an import attribute Rsbuild reads)
import text from './fns.ts' with { type: 'text' }
import { getSecret } from './fns.ts'
export const read = { text, url: new URL('./fns.ts', import.meta.url).href, getSecret }
`,
      },
      entry: 'src/entry.ts',
    })
    const { result } =
      await client.run(`const { text, url, getSecret } = entry.read
return {
  text,
  url: await (await fetch(url)).text(),
  call: typeof getSecret === 'function' && !String(getSecret).includes('MARK_HANDLER'),
}`)
    expect(result).toEqual({ text: fns, url: fns, call: true })
  })
})

describe('rsbuild build: a script naming a Start API, a worker of it', () => {
  test('the worker runs its compiled code', async () => {
    const { client } = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/fns.ts': `${fns}postMessage(String(getSecret))\n`,
        'src/entry.ts': `import W from './fns.ts?worker'
export const worker = () => new W()
`,
      },
      entry: 'src/entry.ts',
    })
    expect({
      handler: client.where('MARK_HANDLER'),
      worker: client.where('postMessage') !== 'nowhere',
    }).toEqual({ handler: 'nowhere', worker: true })
  })
})
