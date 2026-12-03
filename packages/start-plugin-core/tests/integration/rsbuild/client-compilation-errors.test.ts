// Rsbuild build: a client compilation that fails reports its own errors, not
// Start's reading of an output it cannot describe ("No entry file found").
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'

test("an app loader that doesn't resolve fails the build naming the loader", async () => {
  const error: unknown = await buildStart({
    bundler: 'rsbuild',
    files: { 'src/entry.ts': `export const label = 'MARK_ENTRY'\n` },
    entry: 'src/entry.ts',
    rsbuildConfig: {
      tools: {
        rspack: {
          module: {
            rules: [
              { test: /entry\.ts$/, use: [{ loader: 'app-missing-loader' }] },
            ],
          },
        },
      },
    },
  }).then(
    () => expect.fail('the build succeeded'),
    (e: unknown) => e,
  )
  expect(String(error)).toContain('app-missing-loader')
  expect(String(error)).not.toContain('No entry file found')
})
