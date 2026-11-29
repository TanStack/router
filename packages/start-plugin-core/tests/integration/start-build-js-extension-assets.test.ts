/**
 * A `.ts` file Start's Rsbuild loader rule matches but does not compile (an
 * MPEG transport stream segment imported as an asset) is emitted unchanged.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { buildStart } from '../build-start'

const clip = new Uint8Array(188 * 4).map((_, i) =>
  i % 188 === 0 ? 0x47 : (i * 37 + 0x80) & 0xff,
)

test('Rsbuild: a binary .ts file of a dependency imported as an asset is emitted byte for byte', async () => {
  const result = await buildStart({
    bundler: 'rsbuild',
    // Rspack's runtime of an asset-only client bundle reads a name it never
    // declares, which the harness refuses: the server's entry.
    entry: { client: 'client.ts', ssr: 'entry.ts' },
    files: {
      'client.ts': `export {}\n`,
      'node_modules/clips/package.json': JSON.stringify({ name: 'clips' }),
      'node_modules/clips/media/clip.ts': clip,
      'entry.ts': `export { default as clip } from 'clips/media/clip.ts'\n`,
    },
    rsbuildConfig: {
      source: { exclude: [/[\\/]media[\\/]/] },
      tools: {
        rspack: {
          module: {
            rules: [
              {
                test: /[\\/]media[\\/].*\.ts$/,
                type: 'asset/resource',
                generator: { filename: 'clip.out' },
              },
            ],
          },
        },
      },
    },
  })
  const emitted = await readFile(path.join(result.ssr.outDir, 'clip.out'))
  expect(emitted.length).toBe(clip.length)
  expect(emitted.equals(clip)).toBe(true)
})
